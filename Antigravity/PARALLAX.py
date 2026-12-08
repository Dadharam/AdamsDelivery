"""PARALLAX — Parallel Adaptive Reasoning, Learning and Autonomous Execution

A standalone, dependency-free autonomous narrative simulation engine for Adam's Delivery.

Design principles
-----------------
* Event-first, continuously evolving simulation; world state is a projection/memory, not
  a menu of predefined branches that controls the director.
* Learns from temporal player behaviour and observed outcomes.
* Includes a trainable Neural Learning Layer (NLL): contextual MLPs, a recurrent
  temporal sequence model, bounded experience replay and persistent learned weights.
* Evolves declarative policy genomes (never rewrites or executes Python source).
* Generates autonomous world intents: opportunities, pressure, NPC activity, anomalies,
  environmental changes and recovery events.
* Uses causal memory to connect actions, intents and consequences.
* Keeps the 15 canonical endings owned by the game's narrative layer. PARALLAX may
  emit evidence/pressure but cannot create, delete, unlock or rewrite an ending.
* Optional SLM/LLM adapters can be injected. The deterministic engine remains complete
  and usable without a model or network connection.

Quick start
-----------
    from parallax_engine import ParallaxEngine

    engine = ParallaxEngine(seed=418)
    result = engine.step({"type": "explore", "target": "warehouse_roof"})
    print(result["world_intents"])
    print(engine.export_json())

The caller should pass player actions from the authoritative game server and apply
validated intents to its own world. PARALLAX does not own inventory, physics, money,
mission completion or ending unlocks.
"""
from __future__ import annotations

import copy
import hashlib
import json
import math
import random
import time
import uuid
from collections import Counter, defaultdict, deque
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any, Callable, Deque, Dict, Iterable, List, Mapping, Optional, Sequence, Tuple

ENGINE_NAME = "PARALLAX"
ENGINE_FULL_FORM = "Parallel Adaptive Reasoning, Learning and Autonomous Execution"
ENGINE_VERSION = "1.2.0"
CANONICAL_ENDING_COUNT = 15

# ==============================================================================
# THE 15 CANONICAL PARAMETERS (IMMUTABLE SIMULATION BOUNDARIES)
# ==============================================================================
CANONICAL_PARAMETERS = (
    "PARAM_01_ENDINGS_LOCKED",         # 1. Exactly 15 canonical endings locked (01_THE_AWAKENED..15_THE_TRUTH)
    "PARAM_02_KNOWLEDGE_STATES",        # 2. 10 Knowledge States bounded (1..10 in strict order)
    "PARAM_03_SIX_ARCHETYPES",          # 3. Exactly 6 Corrupted Archetypes & Realms
    "PARAM_04_SEVENTEEN_STATS",         # 4. Exactly 17 Hidden Personality Stats constrained
    "PARAM_05_NULL_IRREVERSIBILITY",    # 5. Permanent NULL Irreversibility (Ending 14)
    "PARAM_06_LOOP_FIDELITY",           # 6. New Game+ LOOP Memory Fidelity (Ending 11)
    "PARAM_07_TRUTH_REQUIREMENTS",      # 7. Complete Truth Escape Criteria (Ending 15)
    "PARAM_08_GHOST_PING_SANCTITY",     # 8. Ghost Ping Milestone Sanctity (#SD-1409 at Apt 14B)
    "PARAM_09_OBJECTIVE_PROGRESSION",   # 9. Objective Phase Progression (5 transitions)
    "PARAM_10_EVIDENCE_CATALOG",        # 10. 10 Canonical Evidence Pieces locked
    "PARAM_11_REALM_ID_INTEGRITY",       # 11. Realm ID (VR-XXXX-XXXX) & Client Binding Integrity
    "PARAM_12_FOOD_DELIVERY_MECHANICS", # 12. Courier Mechanics & Scooter Physics Grounded
    "PARAM_13_SMARTPHONE_OS_STRUCTURE", # 13. Smartphone OS Layout Canonical Interface
    "PARAM_14_CORRUPTION_LIMITS",       # 14. World Corruption Level Bounded (0%..100%)
    "PARAM_15_SAFE_FILE_AUTHORITY",     # 15. Safe File Authority Boundaries Quarantined to Game Data
)

CANONICAL_ENDINGS_LIST = (
    "01_THE_AWAKENED", "02_THE_BELIEVER", "03_THE_ARCHITECT", "04_THE_VIRUS",
    "05_THE_REBEL", "06_THE_CONSUMER", "07_THE_INFLUENCER", "08_THE_LONELY_TRUTH",
    "09_THE_COLLECTIVE", "10_THE_PURIST", "11_THE_LOOP", "12_THE_NPC",
    "13_THE_GOD", "14_THE_NULL", "15_THE_TRUTH"
)

CANONICAL_ARCHETYPES = (
    "calculator", "spice", "athletic", "dealmaker", "iron", "oil"
)

CANONICAL_STAT_KEYS = (
    "truth", "curiosity", "skepticism", "empathy", "conformity",
    "rebellion", "influence", "manipulation", "investigation",
    "simulationAwareness", "creatorAwareness", "repair",
    "contradictionDetection", "loopSimilarity", "belief",
    "collectiveBehavior", "outsideAwareness"
)

CANONICAL_EVIDENCE_KEYS = (
    "ev_ghost_ping", "ev_social_echo", "ev_meridian_memo",
    "ev_classifier_weights", "ev_tpose_photo", "ev_dev_commit",
    "ev_memory_gap", "ev_entry_record", "ev_outside_news",
    "ev_arrogance_log"
)

CANONICAL_OBJECTIVES = (
    "COMPLETE DELIVERIES & MAKE RENT",
    "FIX THE AI TO FIX THE WORLD",
    "UNDERSTAND THE SIMULATION",
    "UNDERSTAND WHY I CREATED THIS",
    "ESCAPE"
)


def _now() -> float:
    return time.time()


def _clamp(value: float, low: float = 0.0, high: float = 1.0) -> float:
    return max(low, min(high, float(value)))


def _stable_id(prefix: str, payload: Any) -> str:
    raw = json.dumps(payload, sort_keys=True, default=str).encode("utf-8")
    return prefix + "-" + hashlib.sha1(raw).hexdigest()[:10]


def _jsonable(value: Any) -> Any:
    if isinstance(value, defaultdict):
        return {k: _jsonable(v) for k, v in value.items()}
    if isinstance(value, deque):
        return [_jsonable(v) for v in value]
    if isinstance(value, dict):
        return {str(k): _jsonable(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_jsonable(v) for v in value]
    if isinstance(value, set):
        return sorted(_jsonable(v) for v in value)
    return value


@dataclass
class EngineConfig:
    # Autonomy controls how many independent world intents can be proposed per step.
    max_intents_per_step: int = 3
    autonomous_tick_probability: float = 0.72
    random_event_probability: float = 0.22
    learning_rate: float = 0.18
    policy_mutation_probability: float = 0.16
    policy_crossover_probability: float = 0.12
    policy_retirement_threshold: float = -0.45
    max_policy_population: int = 48
    max_memory_items: int = 600
    max_recent_actions: int = 120
    max_causal_edges: int = 1200
    intent_cooldown_steps: int = 2
    recovery_bias_when_stuck: float = 0.25
    ending_count: int = CANONICAL_ENDING_COUNT
    preserve_canonical_endings: bool = True
    seed: Optional[int] = None


@dataclass
class PlayerModel:
    exploration: float = 0.5
    persistence: float = 0.5
    risk_tolerance: float = 0.5
    social_engagement: float = 0.5
    resource_caution: float = 0.5
    experimentation: float = 0.5
    repetition: float = 0.0
    frustration: float = 0.0
    confidence: float = 0.0
    archetype: str = "unclassified"
    samples: int = 0
    last_action_type: str = ""
    updated_at: float = field(default_factory=_now)

    def as_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class PolicyGene:
    """A safe, declarative behavioural policy; no executable code is stored."""
    id: str
    name: str
    intent_type: str
    trigger: Dict[str, Any]
    effects: Dict[str, Any]
    weight: float = 0.5
    fitness: float = 0.0
    uses: int = 0
    successes: int = 0
    failures: int = 0
    generation: int = 0
    parent_ids: List[str] = field(default_factory=list)
    active: bool = True
    created_at: float = field(default_factory=_now)
    last_used_step: int = -999

    def as_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class CausalRecord:
    id: str
    step: int
    cause_id: str
    effect_id: str
    relation: str
    strength: float
    evidence: Dict[str, Any] = field(default_factory=dict)
    timestamp: float = field(default_factory=_now)


class MemoryStore:
    """Bounded episodic, semantic and causal memory."""
    def __init__(self, max_items: int = 600, max_edges: int = 1200):
        self.max_items = max_items
        self.max_edges = max_edges
        self.episodes: Deque[Dict[str, Any]] = deque(maxlen=max_items)
        self.semantic: Dict[str, Dict[str, Any]] = {}
        self.causal: Deque[Dict[str, Any]] = deque(maxlen=max_edges)
        self.recent_action_signatures: Deque[str] = deque(maxlen=120)

    def remember(self, episode: Mapping[str, Any]) -> None:
        self.episodes.append(copy.deepcopy(dict(episode)))

    def learn_fact(self, key: str, value: Any, confidence: float = 0.5) -> None:
        old = self.semantic.get(key, {})
        self.semantic[key] = {
            "value": copy.deepcopy(value),
            "confidence": _clamp(max(float(old.get("confidence", 0)), confidence)),
            "observations": int(old.get("observations", 0)) + 1,
            "updated_at": _now(),
        }

    def add_cause(self, record: CausalRecord) -> None:
        self.causal.append(asdict(record))

    def recent(self, count: int = 20) -> List[Dict[str, Any]]:
        return list(self.episodes)[-count:]

    def export(self) -> Dict[str, Any]:
        return {"episodes": list(self.episodes), "semantic": self.semantic,
                "causal": list(self.causal), "recent_action_signatures": list(self.recent_action_signatures)}

    @classmethod
    def restore(cls, data: Mapping[str, Any], max_items: int, max_edges: int) -> "MemoryStore":
        obj = cls(max_items, max_edges)
        obj.episodes.extend(data.get("episodes", []))
        obj.semantic = copy.deepcopy(data.get("semantic", {}))
        obj.causal.extend(data.get("causal", []))
        obj.recent_action_signatures.extend(data.get("recent_action_signatures", []))
        return obj


class TemporalLearner:
    """Learns trends and repeated sequences, not just the latest player state."""
    FEATURES = ("exploration", "persistence", "risk_tolerance", "social_engagement",
                "resource_caution", "experimentation", "repetition", "frustration")

    def __init__(self, model: Optional[PlayerModel] = None):
        self.model = model or PlayerModel()
        self.action_window: Deque[Dict[str, Any]] = deque(maxlen=120)
        self.transitions: Counter = Counter()
        self.sequence_counts: Counter = Counter()
        self.outcome_by_action: Dict[str, List[float]] = defaultdict(list)
        self.last_features: Optional[Dict[str, float]] = None

    def observe(self, action: Mapping[str, Any], outcome: Optional[Mapping[str, Any]] = None) -> Dict[str, Any]:
        a = dict(action)
        kind = str(a.get("type", "unknown")).lower()
        prior = self.action_window[-1]["type"] if self.action_window else None
        if prior:
            self.transitions[(prior, kind)] += 1
        self.action_window.append({"type": kind, "action": a, "outcome": dict(outcome or {}), "time": _now()})
        self.model.samples += 1
        self.model.last_action_type = kind
        recent = list(self.action_window)
        types = [x["type"] for x in recent]
        counts = Counter(types)
        n = max(1, len(types))
        repeat = max(counts.values()) / n
        unique = len(counts) / n
        failures = sum(1 for x in recent[-12:] if x.get("outcome", {}).get("success") is False)
        successes = sum(1 for x in recent[-12:] if x.get("outcome", {}).get("success") is True)
        exploration = _clamp((counts.get("explore", 0) + counts.get("investigate", 0) + counts.get("search", 0)) / n * 2.4 + unique * .25)
        social = _clamp((counts.get("talk", 0) + counts.get("help", 0) + counts.get("interact", 0)) / n * 2.5)
        risk = _clamp((counts.get("sprint", 0) + counts.get("steal", 0) + counts.get("confront", 0) + counts.get("shortcut", 0)) / n * 2.4)
        caution = _clamp((counts.get("save", 0) + counts.get("inspect", 0) + counts.get("wait", 0) + counts.get("plan", 0)) / n * 2.4)
        experiment = _clamp(unique * .65 + (counts.get("try", 0) + counts.get("experiment", 0)) / n)
        persistence = _clamp((successes + failures * .65) / max(1, successes + failures) * min(1, len(recent) / 8))
        frustration = _clamp(failures / 6 + (repeat * .25 if failures else 0))
        values = {"exploration": exploration, "persistence": persistence, "risk_tolerance": risk,
                  "social_engagement": social, "resource_caution": caution,
                  "experimentation": experiment, "repetition": _clamp(repeat), "frustration": frustration}
        lr = .28 if self.model.samples < 8 else .13
        for key, value in values.items():
            old = getattr(self.model, key)
            setattr(self.model, key, _clamp(old * (1 - lr) + value * lr))
        self.model.confidence = _clamp(self.model.samples / 30)
        self.model.archetype = self._classify()
        self.model.updated_at = _now()
        self.last_features = values
        if len(types) >= 3:
            self.sequence_counts[tuple(types[-3:])] += 1
        return {"features": values, "archetype": self.model.archetype,
                "confidence": self.model.confidence, "samples": self.model.samples}

    def _classify(self) -> str:
        m = self.model
        scores = {"explorer": m.exploration, "social_connector": m.social_engagement,
                  "risk_taker": m.risk_tolerance, "careful_planner": m.resource_caution,
                  "persistent_optimizer": m.persistence, "experimentalist": m.experimentation}
        name, score = max(scores.items(), key=lambda x: x[1])
        return name if score > .38 else "adaptive_generalist"

    def predict_next(self) -> List[Tuple[str, float]]:
        if not self.action_window:
            return [("explore", .2), ("interact", .2), ("deliver", .2), ("inspect", .2), ("wait", .2)]
        last = self.action_window[-1]["type"]
        candidates = {b: c for (a, b), c in self.transitions.items() if a == last}
        total = sum(candidates.values()) or 1
        return sorted(((k, v / total) for k, v in candidates.items()), key=lambda x: x[1], reverse=True)

    def export(self) -> Dict[str, Any]:
        return {"model": self.model.as_dict(), "action_window": list(self.action_window),
                "transitions": [[list(k), v] for k, v in self.transitions.items()],
                "sequence_counts": [[list(k), v] for k, v in self.sequence_counts.items()],
                "outcome_by_action": dict(self.outcome_by_action)}

    @classmethod
    def restore(cls, data: Mapping[str, Any]) -> "TemporalLearner":
        learner = cls(PlayerModel(**data.get("model", {})))
        learner.action_window.extend(data.get("action_window", []))
        learner.transitions.update({tuple(k): v for k, v in data.get("transitions", [])})
        learner.sequence_counts.update({tuple(k): v for k, v in data.get("sequence_counts", [])})
        learner.outcome_by_action = defaultdict(list, data.get("outcome_by_action", {}))
        return learner


class _DenseNeuralNetwork:
    """Small pure-Python MLP trained with softmax cross-entropy and SGD."""
    def __init__(self, input_size: int, hidden_size: int, output_size: int, rng: random.Random,
                 learning_rate: float = 0.025):
        self.input_size, self.hidden_size, self.output_size = input_size, hidden_size, output_size
        self.learning_rate = learning_rate
        scale1 = math.sqrt(2.0 / input_size)
        scale2 = math.sqrt(2.0 / hidden_size)
        self.w1 = [[rng.uniform(-scale1, scale1) for _ in range(input_size)] for _ in range(hidden_size)]
        self.b1 = [0.0] * hidden_size
        self.w2 = [[rng.uniform(-scale2, scale2) for _ in range(hidden_size)] for _ in range(output_size)]
        self.b2 = [0.0] * output_size
        self.updates = 0

    @staticmethod
    def _softmax(values: Sequence[float]) -> List[float]:
        peak = max(values)
        exps = [math.exp(max(-40.0, min(40.0, v - peak))) for v in values]
        total = sum(exps) or 1.0
        return [v / total for v in exps]

    def forward(self, x: Sequence[float]) -> Tuple[List[float], List[float]]:
        h = [math.tanh(sum(w * v for w, v in zip(row, x)) + b)
             for row, b in zip(self.w1, self.b1)]
        logits = [sum(w * v for w, v in zip(row, h)) + b for row, b in zip(self.w2, self.b2)]
        return h, self._softmax(logits)

    def predict(self, x: Sequence[float]) -> List[float]:
        return self.forward(x)[1]

    def train(self, x: Sequence[float], target: int) -> float:
        h, probs = self.forward(x)
        target = max(0, min(self.output_size - 1, int(target)))
        loss = -math.log(max(1e-9, probs[target]))
        dz2 = list(probs)
        dz2[target] -= 1.0
        old_w2 = [row[:] for row in self.w2]
        for o in range(self.output_size):
            for j in range(self.hidden_size):
                self.w2[o][j] -= self.learning_rate * dz2[o] * h[j]
            self.b2[o] -= self.learning_rate * dz2[o]
        for j in range(self.hidden_size):
            dh = sum(dz2[o] * old_w2[o][j] for o in range(self.output_size)) * (1.0 - h[j] * h[j])
            for i in range(self.input_size):
                self.w1[j][i] -= self.learning_rate * dh * x[i]
            self.b1[j] -= self.learning_rate * dh
        self.updates += 1
        return loss

    def export(self) -> Dict[str, Any]:
        return {"input_size": self.input_size, "hidden_size": self.hidden_size,
                "output_size": self.output_size, "learning_rate": self.learning_rate,
                "w1": self.w1, "b1": self.b1, "w2": self.w2, "b2": self.b2,
                "updates": self.updates}

    @classmethod
    def restore(cls, data: Mapping[str, Any]) -> "_DenseNeuralNetwork":
        obj = cls(int(data["input_size"]), int(data["hidden_size"]), int(data["output_size"]),
                  random.Random(0), float(data.get("learning_rate", .025)))
        for key in ("w1", "b1", "w2", "b2"):
            setattr(obj, key, copy.deepcopy(data[key]))
        obj.updates = int(data.get("updates", 0))
        return obj


class _TemporalRecurrentNetwork:
    """Elman RNN trained by truncated backpropagation through time."""
    def __init__(self, vocab_size: int, hidden_size: int, rng: random.Random, learning_rate: float = .018):
        self.vocab_size, self.hidden_size = vocab_size, hidden_size
        self.learning_rate = learning_rate
        self.wx = [[rng.uniform(-.22, .22) for _ in range(vocab_size)] for _ in range(hidden_size)]
        self.wh = [[rng.uniform(-.18, .18) for _ in range(hidden_size)] for _ in range(hidden_size)]
        self.bh = [0.0] * hidden_size
        self.wo = [[rng.uniform(-.22, .22) for _ in range(hidden_size)] for _ in range(vocab_size)]
        self.bo = [0.0] * vocab_size
        self.updates = 0

    @staticmethod
    def _softmax(values: Sequence[float]) -> List[float]:
        peak=max(values); ex=[math.exp(max(-40.0,min(40.0,v-peak))) for v in values]
        total=sum(ex) or 1.0
        return [v/total for v in ex]

    def _run(self, sequence: Sequence[int]) -> Tuple[List[List[float]], List[float]]:
        h=[0.0]*self.hidden_size; states=[]
        for token in sequence:
            x=[0.0]*self.vocab_size; x[int(token)%self.vocab_size]=1.0
            h=[math.tanh(sum(self.wx[j][k]*x[k] for k in range(self.vocab_size)) +
                         sum(self.wh[j][k]*h[k] for k in range(self.hidden_size)) + self.bh[j])
               for j in range(self.hidden_size)]
            states.append(h[:])
        logits=[sum(self.wo[o][j]*h[j] for j in range(self.hidden_size))+self.bo[o]
                for o in range(self.vocab_size)]
        return states, self._softmax(logits)

    def predict(self, sequence: Sequence[int]) -> List[float]:
        return self._run(sequence)[1] if sequence else [1.0/self.vocab_size]*self.vocab_size

    def train(self, sequence: Sequence[int], target: int) -> float:
        if not sequence: return 0.0
        seq=list(sequence[-10:]); states, probs=self._run(seq)
        target=int(target)%self.vocab_size
        loss=-math.log(max(1e-9,probs[target]))
        dz=probs[:]; dz[target]-=1.0
        last=states[-1]
        old_wo=[r[:] for r in self.wo]
        for o in range(self.vocab_size):
            for j in range(self.hidden_size): self.wo[o][j]-=self.learning_rate*dz[o]*last[j]
            self.bo[o]-=self.learning_rate*dz[o]
        dh=[sum(dz[o]*old_wo[o][j] for o in range(self.vocab_size)) for j in range(self.hidden_size)]
        grad_wx=[[0.0]*self.vocab_size for _ in range(self.hidden_size)]
        grad_wh=[[0.0]*self.hidden_size for _ in range(self.hidden_size)]
        grad_bh=[0.0]*self.hidden_size
        for t in range(len(seq)-1,-1,-1):
            h=states[t]; prev=states[t-1] if t else [0.0]*self.hidden_size
            delta=[dh[j]*(1.0-h[j]*h[j]) for j in range(self.hidden_size)]
            token=seq[t]%self.vocab_size
            for j in range(self.hidden_size):
                grad_wx[j][token]+=delta[j]; grad_bh[j]+=delta[j]
                for k in range(self.hidden_size): grad_wh[j][k]+=delta[j]*prev[k]
            dh=[sum(delta[j]*self.wh[j][k] for j in range(self.hidden_size)) for k in range(self.hidden_size)]
        lr=self.learning_rate
        for j in range(self.hidden_size):
            for k in range(self.vocab_size): self.wx[j][k]-=lr*max(-2,min(2,grad_wx[j][k]))
            for k in range(self.hidden_size): self.wh[j][k]-=lr*max(-2,min(2,grad_wh[j][k]))
            self.bh[j]-=lr*max(-2,min(2,grad_bh[j]))
        self.updates+=1
        return loss

    def export(self) -> Dict[str, Any]:
        return {"vocab_size":self.vocab_size,"hidden_size":self.hidden_size,"learning_rate":self.learning_rate,
                "wx":self.wx,"wh":self.wh,"bh":self.bh,"wo":self.wo,"bo":self.bo,"updates":self.updates}

    @classmethod
    def restore(cls, data: Mapping[str, Any]) -> "_TemporalRecurrentNetwork":
        obj=cls(int(data["vocab_size"]),int(data["hidden_size"]),random.Random(0),float(data.get("learning_rate",.018)))
        for key in ("wx","wh","bh","wo","bo"): setattr(obj,key,copy.deepcopy(data[key]))
        obj.updates=int(data.get("updates",0)); return obj


class NeuralLearningLayer:
    """NLL: trainable behavioural predictor plus recurrent temporal sequence learner.

    Uses only Python's standard library. Training examples are retained in bounded replay
    memory; network weights and replay samples are included in engine persistence.
    """
    ACTIONS = ("explore", "investigate", "search", "talk", "help", "interact", "sprint",
               "steal", "confront", "shortcut", "save", "inspect", "wait", "plan",
               "try", "experiment", "deliver", "unknown")
    FEATURES = ("exploration", "persistence", "risk_tolerance", "social_engagement",
                "resource_caution", "experimentation", "repetition", "frustration")
    def __init__(self, seed: Optional[int] = None, replay_capacity: int = 512,
                 replay_batch_size: int = 12, hidden_size: int = 24):
        self.rng=random.Random(seed); self.replay_capacity=replay_capacity
        self.replay_batch_size=replay_batch_size
        self.action_to_id={name:i for i,name in enumerate(self.ACTIONS)}
        self.network=_DenseNeuralNetwork(len(self.FEATURES)+len(self.ACTIONS)+4,hidden_size,
                                         len(self.ACTIONS),self.rng)
        self.temporal_network=_TemporalRecurrentNetwork(len(self.ACTIONS),16,self.rng)
        self.outcome_network=_DenseNeuralNetwork(len(self.FEATURES)+len(self.ACTIONS)+4,16,2,self.rng,0.02)
        self.replay: Deque[Dict[str, Any]]=deque(maxlen=replay_capacity)
        self.action_history: Deque[int]=deque(maxlen=32)
        self.training_examples=0; self.last_loss=0.0; self.last_temporal_loss=0.0

    def _vector(self, features: Mapping[str, Any], previous_action: str, world: Mapping[str, Any]) -> List[float]:
        x=[_clamp(float(features.get(k,.5))) for k in self.FEATURES]
        one=[0.0]*len(self.ACTIONS); one[self.action_to_id.get(previous_action, self.action_to_id["unknown"])]=1.0
        x.extend(one)
        x.extend(_clamp(float(world.get(k,.5))) for k in
                 ("ambient_tension","world_novelty","social_temperature","resource_pressure"))
        return x

    def observe(self, action: Mapping[str, Any], outcome: Mapping[str, Any],
                features: Mapping[str, Any], previous_action: str,
                world: Mapping[str, Any]) -> Dict[str, Any]:
        kind=str(action.get("type","unknown")).lower()
        target=self.action_to_id.get(kind,self.action_to_id["unknown"])
        seq=list(self.action_history)
        sample={"x":self._vector(features,previous_action,world),"target":target,
                "sequence":seq[-10:],"success":outcome.get("success")}
        self.replay.append(sample)
        self.action_history.append(target)
        self.training_examples+=1
        # Train on the new observation and a random mini-batch of past experiences.
        batch=[sample]
        pool=list(self.replay)
        if len(pool)>1:
            batch.extend(self.rng.choice(pool) for _ in range(min(self.replay_batch_size-1,len(pool)-1)))
        losses=[]; temporal_losses=[]
        for item in batch:
            losses.append(self.network.train(item["x"],item["target"]))
            if item.get("success") is not None:
                self.outcome_network.train(item["x"], 1 if item["success"] else 0)
            if item["sequence"]:
                temporal_losses.append(self.temporal_network.train(item["sequence"],item["target"]))
        self.last_loss=sum(losses)/max(1,len(losses))
        self.last_temporal_loss=sum(temporal_losses)/max(1,len(temporal_losses))
        return {"trained":True,"examples_seen":self.training_examples,"replay_size":len(self.replay),
                "loss":self.last_loss,"temporal_loss":self.last_temporal_loss,
                "predictions":self.predict(features,previous_action,world)}

    def predict(self, features: Mapping[str, Any], previous_action: str,
                world: Mapping[str, Any]) -> Dict[str, Any]:
        probs=self.network.predict(self._vector(features,previous_action,world))
        temporal=self.temporal_network.predict(list(self.action_history)[-10:])
        # Blend contextual and recurrent estimates; recurrent weight increases with data.
        blend=min(.65,self.training_examples/(self.training_examples+20.0))
        combined=[(1-blend)*a+blend*b for a,b in zip(probs,temporal)]
        ranked=sorted(((self.ACTIONS[i],v) for i,v in enumerate(combined)),key=lambda z:z[1],reverse=True)
        outcome_probs=self.outcome_network.predict(self._vector(features,previous_action,world))
        return {"next_actions":[{"action":k,"probability":round(v,5)} for k,v in ranked[:5]],
                "predicted_success_probability":round(outcome_probs[1],5),
                "context_model_updates":self.network.updates,"temporal_model_updates":self.temporal_network.updates,
                "outcome_model_updates":self.outcome_network.updates}

    def export(self) -> Dict[str, Any]:
        return {"network":self.network.export(),"temporal_network":self.temporal_network.export(),
                "outcome_network":self.outcome_network.export(),"replay":list(self.replay),"action_history":list(self.action_history),
                "training_examples":self.training_examples,"last_loss":self.last_loss,
                "last_temporal_loss":self.last_temporal_loss,"replay_capacity":self.replay_capacity,
                "replay_batch_size":self.replay_batch_size}

    @classmethod
    def restore(cls,data:Mapping[str,Any]) -> "NeuralLearningLayer":
        obj=cls(replay_capacity=int(data.get("replay_capacity",512)),
                replay_batch_size=int(data.get("replay_batch_size",12)))
        obj.network=_DenseNeuralNetwork.restore(data["network"])
        obj.temporal_network=_TemporalRecurrentNetwork.restore(data["temporal_network"])
        if data.get("outcome_network"):
            obj.outcome_network=_DenseNeuralNetwork.restore(data["outcome_network"])
        obj.replay.extend(copy.deepcopy(data.get("replay",[])))
        obj.action_history.extend(data.get("action_history",[]))
        obj.training_examples=int(data.get("training_examples",0))
        obj.last_loss=float(data.get("last_loss",0.0)); obj.last_temporal_loss=float(data.get("last_temporal_loss",0.0))
        return obj


class PolicyEvolution:
    """Evolutionary policy population: selection, mutation, crossover and retirement."""
    INTENTS = ("opportunity", "npc_activity", "conflict", "anomaly", "environment",
               "discovery", "recovery", "social_reaction")

    def __init__(self, config: EngineConfig, rng: random.Random):
        self.config, self.rng = config, rng
        self.population: Dict[str, PolicyGene] = {}
        self.generation = 0
        self._seed_population()

    def _seed_population(self) -> None:
        seeds = [
            ("curiosity_echo", "discovery", {"exploration": .58}, {"novelty": .8, "pressure": .2}),
            ("social_ripple", "social_reaction", {"social_engagement": .55}, {"npc_salience": .8}),
            ("adaptive_pressure", "conflict", {"risk_tolerance": .55}, {"pressure": .65, "stakes": .45}),
            ("quiet_opportunity", "opportunity", {"resource_caution": .55}, {"utility": .7, "novelty": .35}),
            ("pattern_break", "anomaly", {"repetition": .55}, {"novelty": .9, "pressure": .25}),
            ("resilience_response", "recovery", {"frustration": .45}, {"recovery": .9, "pressure": .1}),
            ("world_independence", "environment", {"always": True}, {"autonomy": .75, "novelty": .4}),
            ("npc_offscreen_life", "npc_activity", {"always": True}, {"npc_salience": .7, "autonomy": .8}),
        ]
        for name, intent, trigger, effects in seeds:
            gene = PolicyGene(_stable_id("gene", name), name, intent, trigger, effects, weight=.52)
            self.population[gene.id] = gene

    def _match(self, gene: PolicyGene, model: PlayerModel, context: Mapping[str, Any]) -> float:
        trigger = gene.trigger
        if trigger.get("always"):
            return .35
        scores = []
        for key, threshold in trigger.items():
            if hasattr(model, key):
                scores.append(_clamp((getattr(model, key) - float(threshold) + .35) / .7))
        if not scores:
            return .15
        return sum(scores) / len(scores)

    def candidates(self, model: PlayerModel, context: Mapping[str, Any], step: int) -> List[Tuple[PolicyGene, float]]:
        ranked = []
        for gene in self.population.values():
            if not gene.active or step - gene.last_used_step < self.config.intent_cooldown_steps:
                continue
            match = self._match(gene, model, context)
            novelty = float(gene.effects.get("novelty", .25))
            fitness = _clamp(.5 + gene.fitness * .22)
            score = max(.01, gene.weight * (.25 + match) * fitness * (.75 + novelty * .5))
            ranked.append((gene, score))
        return ranked

    def select(self, model: PlayerModel, context: Mapping[str, Any], step: int) -> Optional[PolicyGene]:
        candidates = self.candidates(model, context, step)
        if not candidates:
            return None
        total = sum(s for _, s in candidates)
        pick = self.rng.random() * total
        for gene, score in candidates:
            pick -= score
            if pick <= 0:
                gene.uses += 1
                gene.last_used_step = step
                return gene
        return candidates[-1][0]

    def reward(self, gene_id: str, outcome: Mapping[str, Any]) -> None:
        gene = self.population.get(gene_id)
        if not gene:
            return
        reward = float(outcome.get("reward", 0.0))
        if outcome.get("player_engaged"):
            reward += .25
        if outcome.get("harmful", False):
            reward -= 1.0
        gene.fitness = gene.fitness * .82 + reward * .18
        gene.weight = _clamp(gene.weight + self.config.learning_rate * reward, .05, 1.5)
        if reward >= .15:
            gene.successes += 1
        elif reward < 0:
            gene.failures += 1

    def evolve(self) -> Dict[str, Any]:
        self.generation += 1
        retired = []
        for gene in list(self.population.values()):
            if gene.uses >= 5 and gene.fitness < self.config.policy_retirement_threshold:
                gene.active = False
                retired.append(gene.id)
        active = [g for g in self.population.values() if g.active]
        children = []
        if len(active) >= 2 and self.rng.random() < self.config.policy_crossover_probability:
            p1, p2 = self.rng.sample(active, 2)
            child = self._crossover(p1, p2)
            children.append(child)
        if active and self.rng.random() < self.config.policy_mutation_probability:
            parent = self.rng.choice(active)
            children.append(self._mutate(parent))
        for child in children:
            self.population[child.id] = child
        if len(self.population) > self.config.max_policy_population:
            removable = sorted((g for g in self.population.values() if not g.active or g.uses == 0),
                               key=lambda g: (g.active, g.fitness, g.created_at))
            while len(self.population) > self.config.max_policy_population and removable:
                self.population.pop(removable.pop(0).id, None)
        return {"generation": self.generation, "created": [c.id for c in children], "retired": retired,
                "population": len(self.population)}

    def _mutate(self, parent: PolicyGene) -> PolicyGene:
        trigger, effects = copy.deepcopy(parent.trigger), copy.deepcopy(parent.effects)
        if trigger and "always" not in trigger:
            key = self.rng.choice(list(trigger))
            trigger[key] = _clamp(float(trigger[key]) + self.rng.uniform(-.14, .14), .1, .9)
        key = self.rng.choice(list(effects)) if effects else "novelty"
        effects[key] = _clamp(float(effects.get(key, .4)) + self.rng.uniform(-.2, .2))
        name = parent.name + "_m" + str(self.generation)
        return PolicyGene(_stable_id("gene", [parent.id, name, trigger, effects]), name,
                          parent.intent_type, trigger, effects, parent.weight, parent.fitness * .65,
                          generation=self.generation, parent_ids=[parent.id])

    def _crossover(self, a: PolicyGene, b: PolicyGene) -> PolicyGene:
        intent = self.rng.choice([a.intent_type, b.intent_type])
        trigger = copy.deepcopy(a.trigger if self.rng.random() < .5 else b.trigger)
        effects = {**copy.deepcopy(a.effects), **copy.deepcopy(b.effects)}
        name = "hybrid_" + a.name[:10] + "_" + b.name[:10]
        return PolicyGene(_stable_id("gene", [a.id, b.id, name]), name, intent, trigger, effects,
                          (a.weight + b.weight) / 2, (a.fitness + b.fitness) / 2,
                          generation=self.generation, parent_ids=[a.id, b.id])

    def export(self) -> Dict[str, Any]:
        return {"generation": self.generation, "population": [g.as_dict() for g in self.population.values()]}

    @classmethod
    def restore(cls, data: Mapping[str, Any], config: EngineConfig, rng: random.Random) -> "PolicyEvolution":
        obj = cls(config, rng)
        obj.generation = int(data.get("generation", 0))
        if data.get("population"):
            obj.population = {x["id"]: PolicyGene(**x) for x in data["population"]}
        return obj


class ModelAdapter:
    """Optional adapter contract. Implement generate_structured(prompt)->dict.

    Keep model calls outside the authoritative commit path. Returned proposals are
    untrusted and are always validated by PARALLAX before they become intents.
    """
    def generate_structured(self, prompt: Mapping[str, Any]) -> Mapping[str, Any]:
        raise NotImplementedError


class CanonicalGuardrail:
    """Enforces the 15 locked canonical parameters across all PARALLAX operations."""

    def __init__(self):
        self.violations: List[Dict[str, Any]] = []

    def log_violation(self, param_id: str, reason: str, payload: Any = None) -> None:
        record = {
            "param_id": param_id,
            "reason": reason,
            "payload_summary": str(payload)[:200] if payload is not None else None,
            "timestamp": _now(),
        }
        self.violations.append(record)
        if len(self.violations) > 200:
            self.violations.pop(0)

    def validate_intent(self, intent: Mapping[str, Any]) -> Optional[Dict[str, Any]]:
        """Validates world intents against canonical parameters."""
        try:
            item = copy.deepcopy(dict(intent))
            allowed_types = set(PolicyEvolution.INTENTS) | {
                "quest_proposal", "quest_modification", "world_event", "anomaly"
            }
            if item.get("type") not in allowed_types:
                self.log_violation("PARAM_15_SAFE_FILE_AUTHORITY", f"Disallowed intent type: {item.get('type')}")
                return None

            label = str(item.get("label", "")).strip()
            if not label:
                return None
            item["label"] = label[:140]

            payload = item.get("payload", {})
            if not isinstance(payload, dict):
                return None

            # PARAM_01_ENDINGS_LOCKED: Ending authority check
            forbidden_endings = {"ending", "ending_id", "unlock_ending", "canonical_ending", "rewrite_ending"}
            if forbidden_endings.intersection(item.keys()) or forbidden_endings.intersection(payload.keys()):
                self.log_violation("PARAM_01_ENDINGS_LOCKED", "Intent attempted to bypass ending authority", item)
                return None

            # PARAM_15_SAFE_FILE_AUTHORITY: Safe file execution / code injection check
            code_injection_words = {
                "execute_code", "python", "shell", "sql", "import", "eval", "exec", "__subclasses__", "shutil", "subprocess"
            }
            if code_injection_words.intersection(item.keys()) or code_injection_words.intersection(payload.keys()):
                self.log_violation("PARAM_15_SAFE_FILE_AUTHORITY", "Intent contained forbidden executable directives", item)
                return None

            # PARAM_14_CORRUPTION_LIMITS: Corruption clamping
            if "corruption_level" in payload:
                payload["corruption_level"] = _clamp(float(payload["corruption_level"]), 0.0, 100.0)

            # PARAM_02_KNOWLEDGE_STATES: Knowledge state boundary
            if "knowledge_state" in payload:
                payload["knowledge_state"] = max(1, min(10, int(payload["knowledge_state"])))

            item["payload"] = payload
            item["status"] = "validated"
            item["signature"] = item.get("signature") or _stable_id("sig", [item["type"], item["label"]])
            return item
        except Exception as exc:
            self.log_violation("PARAM_15_SAFE_FILE_AUTHORITY", f"Intent validation exception: {exc}")
            return None

    def validate_quest(self, quest: Mapping[str, Any]) -> Tuple[bool, Optional[str], Dict[str, Any]]:
        """Enforces canonical parameters on generated or active quests."""
        try:
            q = copy.deepcopy(dict(quest))
            qid = str(q.get("id", ""))
            if not qid:
                return False, "Quest missing ID", {}

            # PARAM_01_ENDINGS_LOCKED: Quests cannot grant, rewrite or force an ending
            if "ending_id" in q or "ending" in q:
                self.log_violation("PARAM_01_ENDINGS_LOCKED", "Quest cannot define canonical ending outcomes", qid)
                return False, "PARAM_01: Quests cannot define ending outcomes", {}

            # PARAM_08_GHOST_PING_SANCTITY: Ghost ping check
            if "SD-1409" in qid or q.get("isGhostPing"):
                if q.get("dropId") != "block7" or "14B" not in str(q.get("dropLabel", "")):
                    self.log_violation("PARAM_08_GHOST_PING_SANCTITY", "Ghost ping #SD-1409 destination cannot be altered from Apt 14B", qid)
                    return False, "PARAM_08: Ghost ping #SD-1409 destination cannot be altered from Apt 14B", {}

            # PARAM_12_FOOD_DELIVERY_MECHANICS: Delivery mechanics constraints
            base_pay = float(q.get("basePay", 50))
            if base_pay < 0:
                self.log_violation("PARAM_12_FOOD_DELIVERY_MECHANICS", "Negative base pay disallowed", qid)
                q["basePay"] = 50
            time_limit = float(q.get("timeLimit", 90))
            if time_limit < 15:
                q["timeLimit"] = 15
            elif time_limit > 300:
                q["timeLimit"] = 300
            q["condition"] = _clamp(float(q.get("condition", 100)), 0.0, 100.0)

            # PARAM_03_SIX_ARCHETYPES: Archetype affinity validation
            affinity = q.get("archetypeAffinity")
            if affinity and affinity not in CANONICAL_ARCHETYPES and affinity != "all":
                q["archetypeAffinity"] = "all"

            # PARAM_02_KNOWLEDGE_STATES: Knowledge state requirement
            ks = int(q.get("knowledgeState", 1))
            q["knowledgeState"] = max(1, min(10, ks))

            return True, None, q
        except Exception as exc:
            return False, str(exc), {}

    def validate_quest_modification(self, original_quest: Mapping[str, Any], modification: Mapping[str, Any]) -> Tuple[bool, Optional[str], Dict[str, Any]]:
        """Validates in-flight quest modifications to ensure 15 canonical parameters are honored."""
        orig = dict(original_quest)
        mod = dict(modification)
        qid = str(orig.get("id", mod.get("id", "")))

        # PARAM_08_GHOST_PING_SANCTITY: Canonical Ghost Ping order cannot be rerouted or cancelled
        if orig.get("isGhostPing") or "SD-1409" in qid:
            if "dropId" in mod and mod["dropId"] != "block7":
                self.log_violation("PARAM_08_GHOST_PING_SANCTITY", "Cannot reroute canonical Ghost Ping away from Block 7 Apt 14B", qid)
                return False, "PARAM_08: Ghost Ping #SD-1409 drop target is locked to Block 7 Apt 14B", orig
            if mod.get("status") in ("cancelled", "deleted"):
                self.log_violation("PARAM_08_GHOST_PING_SANCTITY", "Cannot cancel canonical Ghost Ping milestone", qid)
                return False, "PARAM_08: Ghost Ping #SD-1409 milestone cannot be cancelled", orig

        # PARAM_01_ENDINGS_LOCKED: Ending lock
        if "ending_id" in mod or "ending" in mod:
            self.log_violation("PARAM_01_ENDINGS_LOCKED", "Quest modification cannot inject ending unlocks", qid)
            return False, "PARAM_01: Quest modification cannot inject ending unlocks", orig

        # PARAM_05_NULL_IRREVERSIBILITY: Null termination check
        if orig.get("realm_status") == "null_terminated" or mod.get("realm_status") == "null_terminated":
            self.log_violation("PARAM_05_NULL_IRREVERSIBILITY", "Cannot modify quests in a null-terminated realm", qid)
            return False, "PARAM_05: Realm is null_terminated", orig

        merged = {**orig, **mod}
        valid, err, validated_quest = self.validate_quest(merged)
        if not valid:
            return False, err, orig

        # Append to modifications history
        mod_history = list(orig.get("modifications", []))
        mod_history.append({
            "step": mod.get("step", 0),
            "reason": mod.get("reason", "Autonomous PARALLAX route rebalancing"),
            "changes": {k: v for k, v in mod.items() if k not in ("step", "reason", "id", "modifications")},
            "timestamp": _now()
        })
        validated_quest["modifications"] = mod_history
        validated_quest["status"] = "modified"
        return True, None, validated_quest

    def validate_file_mutation(self, rel_path: str, content: Any) -> Tuple[bool, Optional[str]]:
        """Enforces PARAM_15: Safe Game File Authority Boundaries."""
        path_str = str(rel_path).replace("\\", "/").strip()
        if ".." in path_str or path_str.startswith("/"):
            self.log_violation("PARAM_15_SAFE_FILE_AUTHORITY", f"Path traversal attempt: {path_str}")
            return False, "PARAM_15: Path traversal rejected"

        # Disallow non-data file mutations (cannot overwrite executable/code/html files)
        disallowed_exts = {".py", ".bat", ".exe", ".sh", ".cmd", ".vbs", ".dll", ".so", ".html"}
        for ext in disallowed_exts:
            if path_str.endswith(ext):
                self.log_violation("PARAM_15_SAFE_FILE_AUTHORITY", f"Writing to code file disallowed: {path_str}")
                return False, f"PARAM_15: Cannot modify code file {ext}"

        # Allowed target directory is data/
        if not path_str.startswith("data/"):
            self.log_violation("PARAM_15_SAFE_FILE_AUTHORITY", f"Target file must be in data/ directory: {path_str}")
            return False, "PARAM_15: Target file must be in data/ directory"

        return True, None

    def validate_stats(self, stats: Mapping[str, Any]) -> Dict[str, float]:
        """Enforces PARAM_04: 17 Hidden Personality Stats Constrained."""
        clean = {}
        for key in CANONICAL_STAT_KEYS:
            val = stats.get(key, 0)
            try:
                clean[key] = max(0.0, float(val))
            except (ValueError, TypeError):
                clean[key] = 0.0
        return clean

    def export(self) -> Dict[str, Any]:
        return {
            "canonical_parameters_count": len(CANONICAL_PARAMETERS),
            "total_violations_logged": len(self.violations),
            "recent_violations": self.violations[-10:],
            "guardrail_status": "enforcing"
        }


class ParallaxFileAuthority:
    """Authoritative filesystem access for PARALLAX to create and modify game data files."""

    AUTHORIZED_FILES = {
        "active_quests": "data/active_quests.json",
        "dynamic_events": "data/dynamic_events.json",
        "deliveries_catalog": "data/deliveries_catalog.json",
        "pulse_feed": "data/pulse_feed.json",
        "news_feed": "data/news_feed.json",
        "world_state": "data/world_state.json",
    }

    def __init__(self, base_dir: Optional[Path] = None, guardrail: Optional[CanonicalGuardrail] = None):
        self.base_dir = Path(base_dir or Path(__file__).resolve().parent)
        self.data_dir = self.base_dir / "data"
        self.guardrail = guardrail or CanonicalGuardrail()
        self.mutation_log: Deque[Dict[str, Any]] = deque(maxlen=200)
        self._init_data_directory()

    def _init_data_directory(self) -> None:
        try:
            self.data_dir.mkdir(parents=True, exist_ok=True)
            defaults = {
                "active_quests": [],
                "dynamic_events": [],
                "deliveries_catalog": [],
                "pulse_feed": [],
                "news_feed": [],
                "world_state": {"tension": 0.2, "novelty": 0.5, "corruption": 0.0}
            }
            for key, rel in self.AUTHORIZED_FILES.items():
                fpath = self.base_dir / rel
                if not fpath.exists():
                    fpath.write_text(json.dumps(defaults[key], indent=2), encoding="utf-8")
        except Exception as exc:
            self.guardrail.log_violation("PARAM_15_SAFE_FILE_AUTHORITY", f"Directory init exception: {exc}")

    def read_game_file(self, file_key: str) -> Optional[Any]:
        rel = self.AUTHORIZED_FILES.get(file_key, file_key)
        fpath = self.base_dir / rel
        if not fpath.exists():
            return None
        try:
            return json.loads(fpath.read_text(encoding="utf-8"))
        except Exception:
            return None

    def write_game_file(self, file_key: str, content: Any) -> bool:
        rel = self.AUTHORIZED_FILES.get(file_key, file_key)
        valid, reason = self.guardrail.validate_file_mutation(rel, content)
        if not valid:
            return False

        fpath = self.base_dir / rel
        try:
            fpath.parent.mkdir(parents=True, exist_ok=True)
            temp_path = fpath.with_suffix(".tmp")
            temp_path.write_text(json.dumps(_jsonable(content), indent=2, ensure_ascii=False), encoding="utf-8")
            temp_path.replace(fpath)

            self.mutation_log.append({
                "file": rel,
                "timestamp": _now(),
                "status": "success",
            })
            return True
        except Exception as exc:
            self.guardrail.log_violation("PARAM_15_SAFE_FILE_AUTHORITY", f"File write error on {rel}: {exc}")
            return False

    def patch_quests(self, quests: List[Dict[str, Any]]) -> bool:
        return self.write_game_file("active_quests", quests)

    def patch_events(self, events: List[Dict[str, Any]]) -> bool:
        return self.write_game_file("dynamic_events", events)

    def patch_pulse_feed(self, posts: List[Dict[str, Any]]) -> bool:
        return self.write_game_file("pulse_feed", posts)

    def patch_news_feed(self, news: List[Dict[str, Any]]) -> bool:
        return self.write_game_file("news_feed", news)

    def patch_world_state(self, state: Dict[str, Any]) -> bool:
        return self.write_game_file("world_state", state)

    def export(self) -> Dict[str, Any]:
        return {
            "authorized_files": self.AUTHORIZED_FILES,
            "mutation_count": len(self.mutation_log),
            "recent_mutations": list(self.mutation_log)[-20:]
        }


class ParallaxQuestDirector:
    """Generates procedural quests and autonomously modifies active quests within canonical parameters."""

    ZONE_LOCATIONS = {
        "hq": {"label": "SwiftDrop HQ", "x": 0, "z": -14},
        "saffron_kitchen": {"label": "Saffron Flame Kitchen", "x": 32, "z": -24},
        "cafe": {"label": "Velvet Crumb Cafe", "x": -34, "z": -22},
        "market_grocer": {"label": "Cornerstone Market", "x": -54, "z": 24},
        "pharmacy": {"label": "Crossroads Pharmacy", "x": -26, "z": 42},
        "tech_hub": {"label": "ByteLane Depot", "x": 54, "z": 18},
        "atelier": {"label": "Northline Apparel", "x": 28, "z": 48},
        "block7": {"label": "Block 7 (Apt 14B)", "x": 38, "z": 36},
        "crestwood_villa": {"label": "Hale Residence (Crestwood)", "x": 104, "z": 40},
        "alley": {"label": "Back Alley (Kaelen)", "x": -33, "z": -50},
        "substation": {"label": "Relay Substation", "x": -86, "z": -40},
        "civic_plaza": {"label": "Civic Plaza", "x": 0, "z": 85},
    }

    CARGO_TYPES = [
        {"name": "Steaming Tikka Buns", "pickupId": "saffron_kitchen", "fragile": True, "spicy": True, "basePay": 85, "timeLimit": 90, "archetype": "spice"},
        {"name": "Precision Sensor Pod", "pickupId": "tech_hub", "fragile": True, "spicy": False, "basePay": 120, "timeLimit": 85, "archetype": "calculator"},
        {"name": "Sealed Diamond Envelope", "pickupId": "crestwood_villa", "fragile": False, "spicy": False, "basePay": 140, "timeLimit": 100, "archetype": "dealmaker"},
        {"name": "Heavy Industrial Grease", "pickupId": "market_grocer", "fragile": False, "spicy": False, "basePay": 95, "timeLimit": 110, "archetype": "oil"},
        {"name": "Urgent Medical Serum", "pickupId": "pharmacy", "fragile": True, "spicy": False, "basePay": 115, "timeLimit": 75, "archetype": "iron"},
        {"name": "Midnight Rooftop Parcel", "pickupId": "atelier", "fragile": True, "spicy": False, "basePay": 130, "timeLimit": 80, "archetype": "athletic"},
        {"name": "Thermal Cheesecake Trays", "pickupId": "cafe", "fragile": True, "spicy": False, "basePay": 90, "timeLimit": 95, "archetype": "all"},
        {"name": "Encrypted Diagnostic Cartridge", "pickupId": "tech_hub", "fragile": False, "spicy": False, "basePay": 150, "timeLimit": 85, "archetype": "calculator"},
    ]

    def __init__(self, guardrail: CanonicalGuardrail, file_authority: ParallaxFileAuthority, rng: random.Random):
        self.guardrail = guardrail
        self.file_authority = file_authority
        self.rng = rng
        self.active_quests: Dict[str, Dict[str, Any]] = {}
        self.quest_history: Deque[Dict[str, Any]] = deque(maxlen=200)
        self.dynamic_events: Deque[Dict[str, Any]] = deque(maxlen=100)
        self._load_persisted_state()

    def _load_persisted_state(self) -> None:
        saved = self.file_authority.read_game_file("active_quests")
        if isinstance(saved, list):
            for q in saved:
                if isinstance(q, dict) and "id" in q:
                    self.active_quests[q["id"]] = q
        events = self.file_authority.read_game_file("dynamic_events")
        if isinstance(events, list):
            self.dynamic_events.extend(events)

    def generate_quest(self, player_model: PlayerModel, world_snapshot: Mapping[str, Any],
                       knowledge_state: int = 1, step: int = 0) -> Optional[Dict[str, Any]]:
        matching = [c for c in self.CARGO_TYPES if c["archetype"] in (player_model.archetype, "all")]
        if not matching:
            matching = self.CARGO_TYPES
        cargo_template = self.rng.choice(matching)

        drop_options = ["block7", "crestwood_villa", "tech_hub", "cafe", "pharmacy", "alley"]
        if knowledge_state >= 3:
            drop_options.append("substation")
        if knowledge_state >= 5:
            drop_options.append("civic_plaza")

        drop_id = self.rng.choice(drop_options)
        while drop_id == cargo_template["pickupId"]:
            drop_id = self.rng.choice(drop_options)

        drop_info = self.ZONE_LOCATIONS.get(drop_id, {"label": drop_id, "x": 0, "z": 0})
        pickup_info = self.ZONE_LOCATIONS.get(cargo_template["pickupId"], {"label": cargo_template["pickupId"], "x": 0, "z": 0})

        tension = float(world_snapshot.get("ambient_tension", 0.2))
        base_pay = int(cargo_template["basePay"] * (1.0 + tension * 0.4 + player_model.risk_tolerance * 0.2))

        complications = [
            None,
            {"type": "traffic_surge", "label": "Congestion on 4th Ave (-15s time limit, +$30 payout)", "time_delta": -15, "pay_delta": 30},
            {"type": "fragile_cargo", "label": "Vibration sensitivity heightened (Careful over curbs)", "fragility_spike": True},
            {"type": "rival_courier", "label": "Rival SwiftDrop rider spotted taking identical route", "urgency": "high"},
            {"type": "feed_ping", "label": "Pulse feed rumor: dropoff client offered cash tip for sub-60s sprint", "tip_bounty": 45}
        ]
        if knowledge_state >= 2:
            complications.append({"type": "signal_ghost", "label": "Duplicate GPS ping recorded on scanner", "evidence_clue": True})

        chosen_comp = self.rng.choice(complications)
        time_limit = cargo_template["timeLimit"]
        if chosen_comp and "time_delta" in chosen_comp:
            time_limit = max(40, time_limit + chosen_comp["time_delta"])
        if chosen_comp and "pay_delta" in chosen_comp:
            base_pay += chosen_comp["pay_delta"]

        quest_id = _stable_id("quest", [player_model.archetype, step, cargo_template["name"], self.rng.random()])
        quest = {
            "id": quest_id,
            "name": cargo_template["name"],
            "pickupId": cargo_template["pickupId"],
            "pickupName": pickup_info["label"],
            "pickupCoords": {"x": pickup_info["x"], "z": pickup_info["z"]},
            "dropId": drop_id,
            "dropLabel": drop_info["label"],
            "dropCoords": {"x": drop_info["x"], "z": drop_info["z"]},
            "fragile": cargo_template["fragile"],
            "spicy": cargo_template["spicy"],
            "condition": 100,
            "basePay": base_pay,
            "timeLimit": time_limit,
            "complication": chosen_comp,
            "archetypeAffinity": cargo_template["archetype"],
            "knowledgeState": knowledge_state,
            "status": "available",
            "stepCreated": step,
            "modifications": []
        }

        valid, err, validated_quest = self.guardrail.validate_quest(quest)
        if not valid:
            return None

        self.active_quests[quest_id] = validated_quest
        self.quest_history.append(validated_quest)
        self._sync_quests_file()
        return validated_quest

    def modify_quest(self, quest_id: str, modifications: Optional[Dict[str, Any]] = None,
                     reason: str = "Autonomous PARALLAX route rebalancing") -> Optional[Dict[str, Any]]:
        """Autonomously modifies an active quest within the 15 canonical parameters."""
        target_quest = self.active_quests.get(quest_id)
        if not target_quest:
            return None

        mods = dict(modifications or {})
        if not mods:
            mod_types = ["reroute", "surge_bonus", "urgency_spike", "thermal_warning"]
            chosen = self.rng.choice(mod_types)
            if chosen == "reroute":
                options = [k for k in self.ZONE_LOCATIONS if k != target_quest["dropId"] and k != "hq"]
                new_drop = self.rng.choice(options)
                drop_info = self.ZONE_LOCATIONS[new_drop]
                mods = {
                    "dropId": new_drop,
                    "dropLabel": drop_info["label"],
                    "dropCoords": {"x": drop_info["x"], "z": drop_info["z"]},
                    "reason": "Client moved location: updated drop destination"
                }
            elif chosen == "surge_bonus":
                mods = {
                    "basePay": target_quest["basePay"] + 35,
                    "reason": "Customer added priority rush tip (+$35)"
                }
            elif chosen == "urgency_spike":
                mods = {
                    "timeLimit": max(30, int(target_quest["timeLimit"] * 0.8)),
                    "basePay": target_quest["basePay"] + 25,
                    "reason": "Dispatch urgent re-route: fast drop requested"
                }
            elif chosen == "thermal_warning":
                mods = {
                    "fragile": True,
                    "reason": "Cargo thermal integrity fluctuating: handle with care"
                }

        valid, err, modified = self.guardrail.validate_quest_modification(target_quest, mods)
        if not valid:
            return None

        self.active_quests[quest_id] = modified
        self._sync_quests_file()
        return modified

    def generate_random_event(self, player_model: PlayerModel, world_snapshot: Mapping[str, Any],
                              knowledge_state: int = 1, step: int = 0) -> Dict[str, Any]:
        """Generates dynamic world events, news, or pulse social feeds."""
        event_types = [
            ("traffic_jam", "Heavy freight convoy blocked 4th Ave intersections; back-alleys clear.", "environment"),
            ("pulse_leak", "Anonymous Pulse account posted: 'Why do all couriers look tired on Tuesdays?'", "social"),
            ("weather_shift", "Cold industrial fog rolls across District 4; visibility reduced.", "environment"),
            ("syndicate_lead", "Street flyer spotted offering high cash for unopened electronics parcels.", "opportunity"),
            ("glitch_flicker", "Digital street sign flashed raw HTML DOM for half a second.", "anomaly"),
            ("bribe_offer", "Shady buyer Vance spotted lingering near the North-West alleyway.", "opportunity"),
        ]
        if knowledge_state >= 3:
            event_types.append(("substation_hum", "Municipal Relay Substation power draw spiked by 400%.", "anomaly"))
        if knowledge_state >= 5:
            event_types.append(("skybox_tear", "Skybox illumination flicker observed over Civic Plaza.", "anomaly"))

        ev_id, text, category = self.rng.choice(event_types)
        event = {
            "id": _stable_id("event", [ev_id, step, self.rng.random()]),
            "type": ev_id,
            "category": category,
            "text": text,
            "step": step,
            "knowledgeState": knowledge_state,
            "timestamp": _now()
        }
        self.dynamic_events.append(event)
        self.file_authority.patch_events(list(self.dynamic_events))

        if category == "social":
            current_pulse = self.file_authority.read_game_file("pulse_feed") or []
            current_pulse.insert(0, {"handle": "@anon_district4", "time": "Just now", "text": text})
            self.file_authority.patch_pulse_feed(current_pulse[:30])

        return event

    def _sync_quests_file(self) -> None:
        self.file_authority.patch_quests(list(self.active_quests.values()))

    def export(self) -> Dict[str, Any]:
        return {
            "active_quests": list(self.active_quests.values()),
            "quest_history_count": len(self.quest_history),
            "dynamic_events_count": len(self.dynamic_events),
            "recent_events": list(self.dynamic_events)[-15:]
        }


class ParallaxEngine:
    def __init__(self, config: Optional[EngineConfig] = None, seed: Optional[int] = None,
                 model_adapter: Optional[ModelAdapter] = None,
                 base_dir: Optional[Path] = None):
        self.config = config or EngineConfig(seed=seed)
        if seed is not None:
            self.config.seed = seed
        self.rng = random.Random(self.config.seed)
        self.model_adapter = model_adapter
        self.step_count = 0
        self.session_id = str(uuid.uuid4())
        self.player = TemporalLearner()
        self.nll = NeuralLearningLayer(seed=self.config.seed)
        self.memory = MemoryStore(self.config.max_memory_items, self.config.max_causal_edges)
        self.policies = PolicyEvolution(self.config, self.rng)
        
        # Authoritative subsystems & 15-parameter guardrail
        self.guardrail = CanonicalGuardrail()
        self.file_authority = ParallaxFileAuthority(base_dir=base_dir, guardrail=self.guardrail)
        self.quest_director = ParallaxQuestDirector(
            guardrail=self.guardrail,
            file_authority=self.file_authority,
            rng=self.rng
        )

        self.world: Dict[str, Any] = {
            "ambient_tension": .2, "world_novelty": .5, "social_temperature": .5,
            "resource_pressure": .2, "anomaly_pressure": .05, "world_clock": 0,
            "active_threads": [], "npc_agendas": {}, "recent_intents": [],
            "canonical_ending_authority": "narrative_layer", "ending_count": self.config.ending_count,
        }
        self.pending_intents: Dict[str, Dict[str, Any]] = {}
        self.intent_history: Deque[Dict[str, Any]] = deque(maxlen=300)
        self.last_evolution_step = 0
        self.metrics = Counter()

    @property
    def player_model(self) -> PlayerModel:
        return self.player.model

    def step(self, action: Optional[Mapping[str, Any]] = None,
             outcome: Optional[Mapping[str, Any]] = None,
             external_world_observation: Optional[Mapping[str, Any]] = None,
             knowledge_state: int = 1) -> Dict[str, Any]:
        """Advance one cognition/world cycle. action may be None for autonomous ticks."""
        self.step_count += 1
        self.world["world_clock"] = self.step_count
        if external_world_observation:
            self._ingest_world_observation(external_world_observation)
            if "knowledge_state" in external_world_observation:
                knowledge_state = int(external_world_observation["knowledge_state"])

        learning = None
        action_record = None
        if action:
            action_record = dict(action)
            previous_action = self.player.action_window[-1]["type"] if self.player.action_window else "unknown"
            neural_learning = self.nll.observe(action_record, dict(outcome or {}),
                                               self.player_model.as_dict(), previous_action,
                                               self.world_snapshot())
            learning = self.player.observe(action_record, outcome)
            learning["neural_learning"] = neural_learning
            self.memory.recent_action_signatures.append(_stable_id("act", action_record))
            self.memory.remember({"kind": "player_action", "step": self.step_count,
                                  "action": action_record, "outcome": dict(outcome or {}),
                                  "player_model": self.player_model.as_dict()})
            self.metrics["player_actions"] += 1
            self._adapt_world_to_player(action_record, outcome or {})
        else:
            self.metrics["autonomous_ticks"] += 1

        intents = self._cognition_cycle(action_record, outcome or {})
        evolution = None
        if self.step_count - self.last_evolution_step >= 4:
            evolution = self.policies.evolve()
            self.last_evolution_step = self.step_count
        self._update_world_dynamics(intents)

        # Autonomous Quest Generation & Modification on its own (Key for random events & quests)
        autonomous_quest = None
        quest_modification = None
        if self.step_count % 3 == 0 and len(self.quest_director.active_quests) < 4:
            autonomous_quest = self.quest_director.generate_quest(
                self.player_model, self.world_snapshot(), knowledge_state, self.step_count
            )
            if autonomous_quest:
                self.metrics["quests_generated"] += 1

        if self.step_count % 4 == 0 and self.quest_director.active_quests and self.rng.random() < 0.45:
            candidate_id = self.rng.choice(list(self.quest_director.active_quests.keys()))
            quest_modification = self.quest_director.modify_quest(candidate_id)
            if quest_modification:
                self.metrics["quests_modified"] += 1

        autonomous_event = None
        if self.rng.random() < self.config.random_event_probability:
            autonomous_event = self.quest_director.generate_random_event(
                self.player_model, self.world_snapshot(), knowledge_state, self.step_count
            )
            if autonomous_event:
                self.metrics["random_events_triggered"] += 1

        return {
            "engine": ENGINE_NAME,
            "version": ENGINE_VERSION,
            "session_id": self.session_id,
            "step": self.step_count,
            "learning": learning,
            "world_intents": intents,
            "autonomous_quest": autonomous_quest,
            "quest_modification": quest_modification,
            "autonomous_event": autonomous_event,
            "active_quests": list(self.quest_director.active_quests.values()),
            "dynamic_events": list(self.quest_director.dynamic_events)[-10:],
            "evolution": evolution,
            "world_projection": self.world_snapshot(),
            "guardrail_report": self.guardrail.export(),
            "telemetry": self.telemetry()
        }

    def generate_quest(self, knowledge_state: int = 1) -> Optional[Dict[str, Any]]:
        """Explicitly triggers quest generation."""
        q = self.quest_director.generate_quest(self.player_model, self.world_snapshot(), knowledge_state, self.step_count)
        if q:
            self.metrics["quests_generated"] += 1
        return q

    def modify_quest(self, quest_id: str, modifications: Optional[Dict[str, Any]] = None,
                     reason: str = "Autonomous PARALLAX route rebalancing") -> Optional[Dict[str, Any]]:
        """Autonomously modifies an existing quest within the 15 canonical parameters."""
        res = self.quest_director.modify_quest(quest_id, modifications, reason)
        if res:
            self.metrics["quests_modified"] += 1
        return res

    def generate_random_event(self, knowledge_state: int = 1) -> Dict[str, Any]:
        """Explicitly generates a random world event."""
        ev = self.quest_director.generate_random_event(self.player_model, self.world_snapshot(), knowledge_state, self.step_count)
        self.metrics["random_events_triggered"] += 1
        return ev

    def get_active_quests(self) -> List[Dict[str, Any]]:
        return list(self.quest_director.active_quests.values())

    def get_dynamic_events(self) -> List[Dict[str, Any]]:
        return list(self.quest_director.dynamic_events)

    def apply_game_file_change(self, file_key: str, content: Any) -> bool:
        """Applies an authorized game file update through the 15 canonical parameters guardrail."""
        return self.file_authority.write_game_file(file_key, content)

    def get_guardrail_report(self) -> Dict[str, Any]:
        return self.guardrail.export()

    def autonomous_tick(self, external_world_observation: Optional[Mapping[str, Any]] = None) -> Dict[str, Any]:
        """Run a world cycle without requiring a player action."""
        return self.step(None, None, external_world_observation)

    def _adapt_world_to_player(self, action: Mapping[str, Any], outcome: Mapping[str, Any]) -> None:
        # World pressure shifts gradually; it is not a direct branch/ending selector.
        m = self.player_model
        self.world["world_novelty"] = _clamp(.75 * self.world["world_novelty"] + .25 * m.exploration)
        self.world["social_temperature"] = _clamp(.8 * self.world["social_temperature"] + .2 * m.social_engagement)
        self.world["ambient_tension"] = _clamp(.82 * self.world["ambient_tension"] + .18 * (m.risk_tolerance * .55 + m.frustration * .45))
        self.world["resource_pressure"] = _clamp(.85 * self.world["resource_pressure"] + .15 * m.resource_caution)
        if outcome.get("success") is False:
            self.world["ambient_tension"] = _clamp(self.world["ambient_tension"] + .035)
        self.memory.learn_fact("player:archetype", m.archetype, m.confidence)

    def _cognition_cycle(self, action: Optional[Dict[str, Any]], outcome: Mapping[str, Any]) -> List[Dict[str, Any]]:
        """Independent director cycle: infer → propose → validate → remember."""
        context = {"step": self.step_count, "world": self.world_snapshot(),
                   "last_action": action, "outcome": dict(outcome),
                   "memory_recent": self.memory.recent(8),
                   "predicted_actions": self.player.predict_next(),
                   "neural_predictions": self.nll.predict(self.player_model.as_dict(),
                       self.player.action_window[-1]["type"] if self.player.action_window else "unknown",
                       self.world_snapshot())}
        proposals: List[Dict[str, Any]] = []
        # The policy population is one source of intent, not the only source.
        if self.rng.random() <= self.config.autonomous_tick_probability:
            for _ in range(self.config.max_intents_per_step):
                gene = self.policies.select(self.player_model, context, self.step_count)
                if not gene:
                    break
                intent = self._intent_from_gene(gene, context)
                if intent:
                    proposals.append(intent)
        # Autonomous background life can progress even with no player action.
        if self.rng.random() < .38:
            proposals.append(self._background_world_intent(context))
        # Explicit stochasticity: world events are not solely reactions to player flags.
        if self.rng.random() < self.config.random_event_probability:
            proposals.append(self._random_world_intent(context))
        # A model can enrich proposals, but cannot bypass validation or commit.
        if self.model_adapter is not None and self.rng.random() < .25:
            try:
                model_result = self.model_adapter.generate_structured({
                    "task": "propose_narrative_intents", "context": context,
                    "allowed_types": list(PolicyEvolution.INTENTS),
                    "instruction": "Return JSON-like intent proposals only; do not decide canonical endings."})
                for raw in model_result.get("intents", [])[:2]:
                    proposals.append(self._normalize_model_intent(raw))
            except Exception as exc:
                self.metrics["model_adapter_errors"] += 1
                self.memory.remember({"kind": "adapter_error", "step": self.step_count,
                                      "error": type(exc).__name__})
        validated = []
        seen = set()
        for proposal in proposals:
            intent = self.validate_intent(proposal)
            if not intent or intent["signature"] in seen:
                continue
            seen.add(intent["signature"])
            validated.append(intent)
            self.pending_intents[intent["id"]] = intent
            self.intent_history.append(intent)
            self.memory.remember({"kind": "world_intent", "step": self.step_count, "intent": intent})
            self.metrics["intents_generated"] += 1
            gene_id = intent.get("policy_gene_id")
            if gene_id:
                self.policies.reward(gene_id, {"reward": .03, "player_engaged": False})
        return validated[:self.config.max_intents_per_step + 2]

    def _intent_from_gene(self, gene: PolicyGene, context: Mapping[str, Any]) -> Dict[str, Any]:
        effects = gene.effects
        archetype = self.player_model.archetype
        names = {
            "opportunity": ["unusual_delivery_request", "unexpected_resource_lead", "temporary_route_opening"],
            "npc_activity": ["npc_offscreen_decision", "rumour_propagation", "npc_schedule_shift"],
            "conflict": ["competing_delivery_claim", "social_disagreement", "route_complication"],
            "anomaly": ["environmental_glitch", "duplicate_signal", "reality_inconsistency"],
            "environment": ["weather_shift", "district_activity_change", "ambient_world_event"],
            "discovery": ["hidden_trace", "unusual_location_detail", "optional_story_clue"],
            "recovery": ["unexpected_assistance", "alternate_path", "breathing_room"],
            "social_reaction": ["npc_reputation_reaction", "relationship_ripple", "community_response"],
        }
        kind = gene.intent_type if gene.intent_type in names else "environment"
        label = self.rng.choice(names[kind])
        payload = {"novelty": float(effects.get("novelty", .4)),
                   "pressure": float(effects.get("pressure", .25)),
                   "utility": float(effects.get("utility", .4)),
                   "npc_salience": float(effects.get("npc_salience", .3)),
                   "autonomy": float(effects.get("autonomy", .4)),
                   "recovery": float(effects.get("recovery", .1)),
                   "player_archetype_context": archetype,
                   "world_clock": self.step_count}
        return self._new_intent(kind, label, payload, gene.id)

    def _background_world_intent(self, context: Mapping[str, Any]) -> Dict[str, Any]:
        options = [("npc_activity", "an_npc_makes_an_offscreen_choice"),
                   ("environment", "district_routine_changes"),
                   ("social_reaction", "rumour_moves_between_people"),
                   ("opportunity", "a_new_request_enters_the_system")]
        kind, label = self.rng.choice(options)
        return self._new_intent(kind, label, {"autonomy": .85, "novelty": .35,
                               "pressure": self.world["ambient_tension"] * .25,
                               "origin": "background_simulation"})

    def _random_world_intent(self, context: Mapping[str, Any]) -> Dict[str, Any]:
        options = [("anomaly", "unprompted_signal_interference"),
                   ("environment", "unexpected_local_disruption"),
                   ("discovery", "unanticipated_detail_surfaces"),
                   ("opportunity", "unplanned_side_opportunity"),
                   ("npc_activity", "unrelated_npc_encounter")]
        kind, label = self.rng.choice(options)
        return self._new_intent(kind, label, {"autonomy": .95, "novelty": self.rng.uniform(.45, .95),
                               "pressure": self.rng.uniform(.05, .55), "origin": "stochastic_world"})

    def _normalize_model_intent(self, raw: Mapping[str, Any]) -> Dict[str, Any]:
        kind = str(raw.get("type", "environment"))
        label = str(raw.get("label", "model_proposed_world_detail"))[:100]
        payload = raw.get("payload", {}) if isinstance(raw.get("payload", {}), Mapping) else {}
        safe_payload = {k: v for k, v in payload.items() if k in
                        {"novelty", "pressure", "utility", "npc_salience", "autonomy", "recovery", "origin"}}
        safe_payload["origin"] = "model_proposal"
        return self._new_intent(kind, label, safe_payload)

    def _new_intent(self, kind: str, label: str, payload: Mapping[str, Any], gene_id: Optional[str] = None) -> Dict[str, Any]:
        body = {"type": kind, "label": label, "payload": dict(payload), "step": self.step_count}
        intent = {"id": _stable_id("intent", [self.session_id, self.step_count, body, self.rng.random()]),
                  **body, "policy_gene_id": gene_id, "status": "proposed"}
        intent["signature"] = _stable_id("sig", [kind, label, self.step_count // 2])
        return intent

    def validate_intent(self, intent: Mapping[str, Any]) -> Optional[Dict[str, Any]]:
        """Reject malformed, overpowered, ending-writing or unsafe proposals via the 15 canonical parameters."""
        return self.guardrail.validate_intent(intent)

    def acknowledge_intent(self, intent_id: str, result: Mapping[str, Any]) -> bool:
        """Feed server-side outcome back into learning and policy fitness."""
        intent = self.pending_intents.pop(intent_id, None)
        if not intent:
            return False
        outcome = dict(result)
        outcome.setdefault("reward", .15 if outcome.get("player_engaged") else 0.0)
        gene_id = intent.get("policy_gene_id")
        if gene_id:
            self.policies.reward(gene_id, outcome)
        cause = intent.get("id", intent_id)
        effect = str(outcome.get("effect_id", "server_outcome:" + intent_id))
        relation = str(outcome.get("relation", "contributed_to"))[:60]
        record = CausalRecord(_stable_id("cause", [cause, effect, self.step_count]), self.step_count,
                              cause, effect, relation, _clamp(float(outcome.get("causal_strength", .5))),
                              {k: v for k, v in outcome.items() if k in {"success", "player_engaged", "harmful", "reward"}})
        self.memory.add_cause(record)
        self.memory.remember({"kind": "intent_outcome", "step": self.step_count,
                              "intent_id": intent_id, "outcome": outcome})
        self.metrics["intents_acknowledged"] += 1
        return True

    def _ingest_world_observation(self, observation: Mapping[str, Any]) -> None:
        # Only descriptive signals are accepted; server remains authoritative for game state.
        allowed = {"district", "weather", "time_of_day", "active_npc_count", "unresolved_threads",
                   "recent_world_events", "delivery_pressure", "player_location_tag", "knowledge_state", "corruption_level"}
        clean = {k: copy.deepcopy(v) for k, v in observation.items() if k in allowed}
        self.memory.remember({"kind": "external_world_observation", "step": self.step_count, "data": clean})
        if "delivery_pressure" in clean:
            self.world["ambient_tension"] = _clamp(.8 * self.world["ambient_tension"] + .2 * float(clean["delivery_pressure"]))
        if "corruption_level" in clean:
            self.world["anomaly_pressure"] = _clamp(.7 * self.world["anomaly_pressure"] + .3 * (float(clean["corruption_level"]) / 100.0))

    def _update_world_dynamics(self, intents: Sequence[Mapping[str, Any]]) -> None:
        # Internal world simulation drifts even without player input.
        self.world["ambient_tension"] = _clamp(self.world["ambient_tension"] * .985 + self.rng.uniform(-.012, .018))
        self.world["world_novelty"] = _clamp(self.world["world_novelty"] * .99 + self.rng.uniform(-.008, .012))
        self.world["social_temperature"] = _clamp(self.world["social_temperature"] * .992 + self.rng.uniform(-.01, .01))
        self.world["anomaly_pressure"] = _clamp(self.world["anomaly_pressure"] * .97 + sum(
            .025 for x in intents if x["type"] == "anomaly"))
        recent = list(self.world.get("recent_intents", []))
        recent.extend(x["label"] for x in intents)
        self.world["recent_intents"] = recent[-20:]
        # A small living-world thread pool. Narrative/server code decides what these mean.
        for intent in intents:
            if intent["type"] in ("opportunity", "discovery", "conflict", "anomaly"):
                self.world["active_threads"].append({"id": intent["id"], "kind": intent["type"],
                                                      "label": intent["label"], "born": self.step_count,
                                                      "salience": intent["payload"].get("novelty", .4)})
        self.world["active_threads"] = self.world["active_threads"][-40:]

    def world_snapshot(self) -> Dict[str, Any]:
        return copy.deepcopy(self.world)

    def telemetry(self) -> Dict[str, Any]:
        return {"player_archetype": self.player_model.archetype,
                "player_samples": self.player_model.samples,
                "policy_generation": self.policies.generation,
                "policy_population": len(self.policies.population),
                "active_policies": sum(1 for p in self.policies.population.values() if p.active),
                "memory_episodes": len(self.memory.episodes),
                "causal_records": len(self.memory.causal),
                "nll_training_examples": self.nll.training_examples,
                "nll_replay_size": len(self.nll.replay),
                "nll_context_network_updates": self.nll.network.updates,
                "nll_temporal_network_updates": self.nll.temporal_network.updates,
                "nll_outcome_network_updates": self.nll.outcome_network.updates,
                "nll_last_loss": round(self.nll.last_loss, 6),
                "pending_intents": len(self.pending_intents),
                "active_quests_count": len(self.quest_director.active_quests),
                "dynamic_events_count": len(self.quest_director.dynamic_events),
                "guardrail_violations": len(self.guardrail.violations),
                "metrics": dict(self.metrics)}

    def export_state(self) -> Dict[str, Any]:
        return {"engine": ENGINE_NAME, "version": ENGINE_VERSION, "config": asdict(self.config),
                "session_id": self.session_id, "step_count": self.step_count,
                "world": self.world_snapshot(), "player": self.player.export(),
                "nll": self.nll.export(), "memory": self.memory.export(), "policies": self.policies.export(),
                "pending_intents": copy.deepcopy(self.pending_intents),
                "intent_history": list(self.intent_history), "last_evolution_step": self.last_evolution_step,
                "guardrail": self.guardrail.export(),
                "file_authority": self.file_authority.export(),
                "quest_director": self.quest_director.export(),
                "metrics": dict(self.metrics), "rng_state": self.rng.getstate()}

    def export_json(self, indent: int = 2) -> str:
        state = self.export_state()
        state.pop("rng_state", None)  # JSON portability; restore uses a fresh deterministic stream.
        return json.dumps(_jsonable(state), indent=indent, ensure_ascii=False)

    @classmethod
    def from_state(cls, state: Mapping[str, Any], model_adapter: Optional[ModelAdapter] = None,
                   base_dir: Optional[Path] = None) -> "ParallaxEngine":
        config = EngineConfig(**state.get("config", {}))
        obj = cls(config=config, model_adapter=model_adapter, base_dir=base_dir)
        obj.session_id = state.get("session_id", obj.session_id)
        obj.step_count = int(state.get("step_count", 0))
        obj.world = copy.deepcopy(state.get("world", obj.world))
        obj.player = TemporalLearner.restore(state.get("player", {}))
        if state.get("nll"):
            obj.nll = NeuralLearningLayer.restore(state["nll"])
        obj.memory = MemoryStore.restore(state.get("memory", {}), config.max_memory_items, config.max_causal_edges)
        obj.policies = PolicyEvolution.restore(state.get("policies", {}), config, obj.rng)
        obj.pending_intents = copy.deepcopy(state.get("pending_intents", {}))
        obj.intent_history.extend(state.get("intent_history", []))
        obj.last_evolution_step = int(state.get("last_evolution_step", 0))
        obj.metrics.update(state.get("metrics", {}))

        # Restore quest director state if available
        qd_data = state.get("quest_director", {})
        if qd_data and "active_quests" in qd_data:
            obj.quest_director.active_quests = {q["id"]: q for q in qd_data["active_quests"] if "id" in q}
        return obj

    @classmethod
    def from_json(cls, raw: str, model_adapter: Optional[ModelAdapter] = None,
                  base_dir: Optional[Path] = None) -> "ParallaxEngine":
        return cls.from_state(json.loads(raw), model_adapter=model_adapter, base_dir=base_dir)


# Compatibility aliases for integrations that used earlier prototype naming.
PARALLAX = ParallaxEngine

__all__ = ["ParallaxEngine", "PARALLAX", "EngineConfig", "PlayerModel", "PolicyGene",
           "PolicyEvolution", "TemporalLearner", "NeuralLearningLayer", "MemoryStore", "ModelAdapter",
           "CanonicalGuardrail", "ParallaxFileAuthority", "ParallaxQuestDirector",
           "CANONICAL_PARAMETERS", "CANONICAL_ENDINGS_LIST", "CANONICAL_ARCHETYPES",
           "CANONICAL_STAT_KEYS", "CANONICAL_EVIDENCE_KEYS", "CANONICAL_OBJECTIVES",
           "ENGINE_NAME", "ENGINE_FULL_FORM", "ENGINE_VERSION", "CANONICAL_ENDING_COUNT"]


if __name__ == "__main__":
    engine = ParallaxEngine(seed=418)
    demo_actions = [
        ({"type": "explore", "target": "loading_bay"}, {"success": True}),
        ({"type": "inspect", "target": "duplicate_manifest"}, {"success": True}),
        ({"type": "talk", "target": "dispatcher"}, {"success": True}),
        ({"type": "shortcut", "target": "service_lane"}, {"success": False}),
        ({"type": "explore", "target": "closed_platform"}, {"success": True}),
    ]
    for action, result in demo_actions:
        output = engine.step(action, result)
        print(json.dumps({"step": output["step"], "archetype": output["learning"]["archetype"],
                          "intents": [x["label"] for x in output["world_intents"]],
                          "generation": output["telemetry"]["policy_generation"]}, indent=2))
    print("\nPARALLAX demo complete. Export with engine.export_json().")

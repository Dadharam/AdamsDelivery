/**
 * Dynamic NPC Dialogue & Choice UI for ADAM'S DELIVERY.
 * Records narrative choices for hidden psychological stats and NG+ LOOP memory.
 */

window.DIALOGUE = (function () {
    let isOpen = false;
    let currentChoices = [];

    function open(speaker, text, choices, tag = "") {
        isOpen = true;
        currentChoices = choices || [];
        document.exitPointerLock && document.exitPointerLock();
        window.PHONE.close();

        const box = document.getElementById("dialogue");
        box.style.display = "block";
        document.getElementById("dialogueName").textContent = speaker + (tag ? ` // ${tag}` : "");
        document.getElementById("dialogueText").textContent = text;

        const choiceBox = document.getElementById("dialogueChoices");
        choiceBox.innerHTML = "";
        currentChoices.forEach((c, idx) => {
            const btn = document.createElement("button");
            btn.className = "choiceBtn" + (c.secondary ? " secondary" : "") + (c.danger ? " danger" : "");
            btn.textContent = `[${idx + 1}] ${c.label}`;
            btn.onclick = () => {
                if (c.onSelect) c.onSelect();
            };
            choiceBox.appendChild(btn);
        });
    }

    function close(relock = true) {
        isOpen = false;
        currentChoices = [];
        const box = document.getElementById("dialogue");
        if (box) box.style.display = "none";
        if (relock) {
            const canvas = document.getElementById("gameCanvas");
            if (canvas && canvas.requestPointerLock) {
                try { canvas.requestPointerLock(); } catch (e) {}
            }
        }
    }

    function handleNumberKey(numIdx) {
        if (!isOpen) return false;
        const choice = currentChoices[numIdx];
        if (choice && choice.onSelect) {
            choice.onSelect();
            return true;
        }
        return false;
    }

    return {
        open,
        close,
        handleNumberKey,
        isOpen: () => isOpen
    };
})();

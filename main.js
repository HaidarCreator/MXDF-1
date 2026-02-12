let sprites = [];
let activeSpriteId = null;
let backgroundSVG = null;
let isGameRunning = false;
let keys = {};
let errorsCaught = new Set();

const editorGlobal = document.getElementById('code-editor');
const editorLocal = document.getElementById('sprite-local-code');
const consolePanel = document.getElementById('console-panel');

const defaultCode = `#include "MXDF.hpp"\n\nint main() {\n    Window app("Mon Jeu", 1280, 720);\n\n    while(app.isOpen()) {\n        app.clear();\n        // Le moteur gère les sprites automatiquement\n        app.display();\n    }\n    return 0;\n}`;

const defaultMovementCode = `void update() {\n    if (isKeyPressed("ArrowRight")) x += 5;\n    if (isKeyPressed("ArrowLeft")) x -= 5;\n    if (isKeyPressed("ArrowUp")) y += 5;\n    if (isKeyPressed("ArrowDown")) y -= 5;\n}`;

window.onload = () => { 
    editorGlobal.value = defaultCode;
    createNewSprite("Joueur"); 
    logConsole("Moteur prêt. Prêt à coder ?", "info");
};

window.addEventListener('keydown', e => keys[e.key] = true);
window.addEventListener('keyup', e => keys[e.key] = false);

function isKeyPressed(key) { return keys[key] || false; }

function logConsole(msg, type = 'info') {
    const entry = document.createElement('div');
    entry.className = `log-${type}`;
    entry.innerText = `> ${msg}`;
    consolePanel.appendChild(entry);
    consolePanel.scrollTop = consolePanel.scrollHeight;
}

function clearConsole() {
    consolePanel.innerHTML = '';
    errorsCaught.clear();
}

async function exportProject() {
    logConsole("Préparation de l'exportation...", "info");
    const zip = new JSZip();
    const projectData = {
        globalCode: editorGlobal.value,
        background: backgroundSVG,
        sprites: sprites.map(s => ({
            id: s.id, name: s.name, x: s.x, y: s.y,
            rotation: s.rotation, scale: s.scale,
            activeCostumeIndex: s.activeCostumeIndex,
            localCode: s.localCode,
            costumes: s.costumes.map(c => ({ name: c.name, content: c.content })),
            sounds: s.sounds
        }))
    };

    zip.file("project_config.json", JSON.stringify(projectData, null, 4));
    zip.file("main.cpp", editorGlobal.value);

    const assets = zip.folder("assets");
    sprites.forEach(s => {
        s.costumes.forEach(c => {
            assets.file(`${s.name}_${c.name.replace(/\s+/g, '_')}`, c.content);
        });
    });

    const content = await zip.generateAsync({type:"blob"});
    const link = document.createElement("a");
    link.href = URL.createObjectURL(content);
    link.download = `mxdf_project_${Date.now()}.zip`;
    link.click();
    logConsole("Projet exporté avec succès ! (.zip)", "info");
}

async function importProject(event) {
    const file = event.target.files[0];
    if (!file) return;

    try {
        logConsole("Lecture du fichier ZIP...", "info");
        const zip = await JSZip.loadAsync(file);
        const projectJsonFile = zip.file("project_config.json");
        if(!projectJsonFile) throw new Error("Fichier project_config.json manquant dans le ZIP.");
        
        const projectJson = await projectJsonFile.async("string");
        const data = JSON.parse(projectJson);

        editorGlobal.value = data.globalCode;
        backgroundSVG = data.background;
        sprites = data.sprites;

        if (backgroundSVG) {
            const thumb = document.getElementById('bg-thumb');
            thumb.innerHTML = backgroundSVG;
            thumb.classList.remove('opacity-50');
            document.getElementById('bg-delete-btn').classList.remove('hidden');
        }

        if (sprites.length > 0) selectSprite(sprites[0].id);
        renderAll();
        logConsole("Projet importé avec succès.", "info");
    } catch (err) {
        logConsole(`Erreur d'importation : ${err.message}`, "error");
    }
    event.target.value = '';
}

function createNewSprite(name) {
    const id = Date.now();
    sprites.push({
        id, name: name || `Sprite_${sprites.length + 1}`,
        x: 0, y: 0, rotation: 0, scale: 100, 
        costumes: [], activeCostumeIndex: 0,
        sounds: [],
        localCode: defaultMovementCode
    });
    selectSprite(id);
}

function selectSprite(id) {
    activeSpriteId = id;
    const s = sprites.find(x => x.id === id);
    if(!s) return;
    document.getElementById('prop-name').value = s.name;
    document.getElementById('prop-x').value = s.x;
    document.getElementById('prop-y').value = s.y;
    editorLocal.value = s.localCode;
    renderAll();
}

function deleteSprite(e, id) {
    e.stopPropagation();
    sprites = sprites.filter(s => s.id !== id);
    if (sprites.length > 0) selectSprite(sprites[0].id);
    else { activeSpriteId = null; renderAll(); }
}

function handleFileUpload(event) {
    const file = event.target.files[0];
    if (file && file.type === "image/svg+xml") {
        const reader = new FileReader();
        reader.onload = (e) => {
            const s = sprites.find(x => x.id === activeSpriteId);
            if(s) {
                s.costumes.push({ name: file.name, content: e.target.result });
                s.activeCostumeIndex = s.costumes.length - 1;
            }
            renderAll();
        };
        reader.readAsText(file);
    }
}

function handleBackgroundUpload(event) {
    const file = event.target.files[0];
    if (file && file.type === "image/svg+xml") {
        const reader = new FileReader();
        reader.onload = (e) => {
            backgroundSVG = e.target.result;
            const thumb = document.getElementById('bg-thumb');
            thumb.innerHTML = backgroundSVG;
            thumb.classList.remove('opacity-50');
            document.getElementById('bg-delete-btn').classList.remove('hidden');
            renderAll();
        };
        reader.readAsText(file);
    }
}

function deleteBackground(e) {
    e.stopPropagation();
    backgroundSVG = null;
    const thumb = document.getElementById('bg-thumb');
    thumb.innerHTML = '<span class="text-zinc-800 text-lg">+</span>';
    thumb.classList.add('opacity-50');
    document.getElementById('bg-delete-btn').classList.add('hidden');
    renderAll();
}

function handleSoundUpload(event) {
    const file = event.target.files[0];
    if (file) {
        const s = sprites.find(x => x.id === activeSpriteId);
        if(s) {
            s.sounds.push({ name: file.name });
            renderSoundList();
            logConsole(`Son ajouté : ${file.name}`, "info");
        }
    }
}

function switchTab(tabId) {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.getElementById(`btn-${tabId}`).classList.add('active');
    document.getElementById('tab-costumes').classList.add('hidden');
    document.getElementById('tab-sprite-code').classList.add('hidden');
    document.getElementById('tab-sounds').classList.add('hidden');
    document.getElementById(`tab-${tabId}`).classList.remove('hidden');
}

function updateActiveSprite() {
    const s = sprites.find(x => x.id === activeSpriteId);
    if(!s) return;
    s.name = document.getElementById('prop-name').value;
    s.x = parseInt(document.getElementById('prop-x').value) || 0;
    s.y = parseInt(document.getElementById('prop-y').value) || 0;
    s.localCode = editorLocal.value;
    renderAll();
}

function renderAll() {
    renderSpriteList();
    renderCostumeList();
    renderSoundList();
    refreshPreview();
}

function renderSpriteList() {
    const list = document.getElementById('sprite-list');
    list.innerHTML = '';
    sprites.forEach(s => {
        const div = document.createElement('div');
        div.className = `sprite-card ${s.id === activeSpriteId ? 'active' : ''}`;
        div.onclick = () => selectSprite(s.id);
        div.innerHTML = `
            <div class="delete-btn-mini opacity-100" onclick="deleteSprite(event, ${s.id})">✕</div>
            <div class="w-full h-full p-2 flex items-center justify-center opacity-40">
                ${s.costumes.length > 0 ? s.costumes[s.activeCostumeIndex].content : '<span class="text-[8px] font-bold">VIDE</span>'}
            </div>
            <div class="sprite-name-tag text-[9px] font-bold truncate px-1">${s.name}</div>
        `;
        list.appendChild(div);
    });
}

function renderCostumeList() {
    const list = document.getElementById('costume-list');
    list.innerHTML = '';
    const s = sprites.find(x => x.id === activeSpriteId);
    if(!s) return;
    s.costumes.forEach((c, i) => {
        const container = document.createElement('div');
        container.className = `relative`;
        container.innerHTML = `
            <div class="w-14 h-14 flex-shrink-0 bg-[#0f0f0f] border-2 rounded-lg ${s.activeCostumeIndex === i ? 'border-blue-500' : 'border-zinc-800'} p-1.5 cursor-pointer hover:border-zinc-600 transition" onclick="setCostume(${i})">
                ${c.content}
            </div>
        `;
        list.appendChild(container);
    });
}

function setCostume(i) {
    const s = sprites.find(x => x.id === activeSpriteId);
    if(s) { s.activeCostumeIndex = i; renderAll(); }
}

function renderSoundList() {
    const list = document.getElementById('sound-list');
    const s = sprites.find(x => x.id === activeSpriteId);
    list.innerHTML = '';
    if(!s || s.sounds.length === 0) return;
    s.sounds.forEach((sound, index) => {
        const div = document.createElement('div');
        div.className = "bg-zinc-800 p-2 rounded text-[9px] flex items-center gap-2 border border-zinc-700";
        div.innerHTML = `🔊 ${sound.name}`;
        list.appendChild(div);
    });
}

function refreshPreview() {
    document.getElementById('background-layer').innerHTML = backgroundSVG || '';
    const spriteLayer = document.getElementById('sprites-layer');
    spriteLayer.innerHTML = '';
    sprites.forEach(s => {
        if(s.costumes.length > 0) {
            const div = document.createElement('div');
            div.style.position = 'absolute';
            div.style.left = (240 + s.x) + 'px';
            div.style.top = (180 - s.y) + 'px';
            div.style.transform = `translate(-50%, -50%) rotate(${s.rotation}deg) scale(${s.scale/100})`;
            div.style.width = '50px';
            div.innerHTML = s.costumes[s.activeCostumeIndex].content;
            spriteLayer.appendChild(div);
        }
    });
}

function gameLoop() {
    if(!isGameRunning) return;
    
    sprites.forEach(s => {
        // Simulation de l'environnement pour le script local
        let x = s.x; let y = s.y; let rotation = s.rotation;
        
        try {
            // On extrait le corps de la fonction update
            const body = s.localCode.replace(/void\s+update\s*\(\)\s*\{/, '').replace(/\}$/, '');
            eval(body);
            
            s.x = x; s.y = y; s.rotation = rotation;
        } catch(err) {
            const errorId = `${s.name}-${err.message}`;
            if(!errorsCaught.has(errorId)) {
                logConsole(`Erreur dans [${s.name}] : ${err.message}`, "error");
                errorsCaught.add(errorId);
            }
        }
    });
    
    refreshPreview();
    requestAnimationFrame(gameLoop);
}

function togglePreview() {
    const w = document.getElementById('preview-window');
    const runBtn = document.getElementById('run-text');
    const runIcon = document.getElementById('run-icon');

    isGameRunning = (w.style.display !== 'flex');
    w.style.display = isGameRunning ? 'flex' : 'none';
    
    if(isGameRunning) {
        clearConsole();
        logConsole("Lancement de la simulation...", "info");
        runBtn.innerText = "ARRÊTER";
        runIcon.innerText = "◼";
        gameLoop();
    } else {
        runBtn.innerText = "LANCER LE JEU";
        runIcon.innerText = "▶";
        logConsole("Simulation arrêtée.", "info");
    }
}

function clearCode() { if(confirm("Réinitialiser le code moteur ?")) editorGlobal.value = defaultCode; }
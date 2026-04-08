// renderer/app/components/VisualInspektor.js
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.165.0/build/three.module.js";

export class VisualInspektor {
    constructor(scene, parent) {
        this.scene = scene;
        this.parent = parent;
        
        // Create a secondary 'Close-up' camera for inspection
        this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 1000);
        this.camera.position.set(15, 10, 30);
        
        // Visual Damage / Stress Shader (Felt Coherence)
        this.material = new THREE.MeshPhongMaterial({
            color: 0x00f0ff,
            emissive: 0x003344,
            shininess: 100,
            transparent: true,
            opacity: 0.9
        });

        this.setupUI(parent);
    }

    setupUI(parent) {
        const container = document.createElement("div");
        container.id = "inspektor-panel";
        container.style.cssText = `
            position: absolute;
            top: 120px;
            right: 40px;
            width: 200px;
            height: 200px;
            border: 1px solid var(--plasma);
            background: var(--obsidian);
            overflow: hidden;
            display: flex;
            flex-direction: column;
            z-index: 1000;
        `;
        
        const label = document.createElement("div");
        label.className = "panel-label";
        label.style.padding = "5px";
        label.textContent = "BODY INSPECTOR";
        container.appendChild(label);
        
        const canvasContainer = document.createElement("div");
        canvasContainer.id = "inspektor-canvas-root";
        canvasContainer.style.flex = "1";
        container.appendChild(canvasContainer);

        const stats = document.createElement("div");
        stats.style.padding = "10px";
        stats.innerHTML = `
            <div class="pill-label">INTEGRITY</div>
            <div id="integrity-val" class="pill-value" style="font-size: 14px; color: var(--emerald)">100%</div>
        `;
        container.appendChild(stats);

        parent.appendChild(container);
    }

    update(state) {
        if (!state || !state.xwing) return;
        
        // Sync Inspektor camera to follow but stay close to body
        const pos = state.xwing.position;
        this.camera.lookAt(pos.x, pos.y, pos.z);
        this.camera.position.set(pos.x + 10, pos.y + 5, pos.z + 15);
        
        const hull = state.xwing.hull || 100;
        const el = document.getElementById("integrity-val");
        if (el) {
            el.textContent = `${hull.toFixed(1)}%`;
            el.style.color = hull < 30 ? "var(--molten)" : "var(--emerald)";
        }
    }
}

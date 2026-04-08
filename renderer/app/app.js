// renderer/app/app.js
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.165.0/build/three.module.js";
import { OrbitControls } from "https://cdn.jsdelivr.net/npm/three@0.165.0/examples/jsm/controls/OrbitControls.js";
import { EffectComposer } from "https://cdn.jsdelivr.net/npm/three@0.165.0/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "https://cdn.jsdelivr.net/npm/three@0.165.0/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "https://cdn.jsdelivr.net/npm/three@0.165.0/examples/jsm/postprocessing/UnrealBloomPass.js";
import { WaterfallMonitor } from "./components/WaterfallMonitor.js";
import { TrainingArena } from "./components/TrainingArena.js";
import { VisualInspektor } from "./components/VisualInspektor.js";
import { Mulberry32, round6 } from "./core/UniversalPhysicsKernel.js";

class CinematicDeck {
    constructor() {
        this.frameIndex = 0;
        this.isPlaying = true;
        this.currentTrace = null;
        this.meshes = { ties: new Map(), torpedoes: new Map(), obstacles: new Map() };
        
        try {
            this.init();
        } catch (e) {
            this.showError("BOOT ERROR: " + e.message);
        }
    }

    async init() {
        // 1. Scene Setup
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x050508);
        this.scene.fog = new THREE.FogExp2(0x000508, 0.0007);

        this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 5000);
        this.camera.position.set(0, 150, 400);

        this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.setPixelRatio(window.devicePixelRatio);
        
        const container = document.getElementById("app");
        if (!container) throw new Error("DOM Element #app not found");
        container.appendChild(this.renderer.domElement);

        // 2. Post Processing
        this.composer = new EffectComposer(this.renderer);
        this.composer.addPass(new RenderPass(this.scene, this.camera));
        this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 1.2, 0.4, 0.85));

        // 3. Controls
        this.controls = new OrbitControls(this.camera, this.renderer.domElement);
        this.controls.enableDamping = true;

        // 4. Built Environment
        const grid = new THREE.GridHelper(2000, 100, 0x00ff88, 0x112211);
        grid.material.opacity = 0.15;
        grid.material.transparent = true;
        this.scene.add(grid);
        this.scene.add(new THREE.AmbientLight(0xffffff, 0.2));
        const sun = new THREE.DirectionalLight(0x00ff88, 1.0);
        sun.position.set(100, 200, 100);
        this.scene.add(sun);

        // 5. Build Meshes
        this.swarmGroup = new THREE.Group();
        this.scene.add(this.swarmGroup);
        
        this.xwingMesh = new THREE.Mesh(
            new THREE.ConeGeometry(4, 15, 3),
            new THREE.MeshStandardMaterial({ color: 0x00f2ff, emissive: 0x00f2ff, emissiveIntensity: 1 })
        );
        this.xwingMesh.rotation.x = Math.PI / 2;
        this.swarmGroup.add(this.xwingMesh);

        // 6. UI Handlers
        this.setupUI();

        // 7. Start Loop immediately
        this.buildEnvironment();
        this.buildSwarmObjects();
        this.buildCommandDeck();
        
        // Add High-Fidelity Infrastructure
        this.waterfall = new WaterfallMonitor(this.scene, { x: -120, y: 60, z: -50 });
        this.arena = new TrainingArena(this.scene);
        this.inspektor = new VisualInspektor(this.scene, document.getElementById("app"));
        
        await this.loadTrace();
        this.animate();
    }

    setupUI() {
        const scrubber = document.getElementById("scrubber");
        if (scrubber) {
            scrubber.oninput = (e) => {
                this.frameIndex = parseInt(e.target.value);
                this.isPlaying = false;
                this.syncFrame();
            };
        }

        const commandDeck = document.querySelector(".control-deck");
        if (commandDeck) {
            const btnArena = document.getElementById("toggleArena");
            if (btnArena) {
                btnArena.onclick = () => {
                    this.arenaMode = !this.arenaMode;
                    this.addLog(`[SYSTEM] ARENA MODE: ${this.arenaMode ? "ON" : "OFF"}`);
                    if (this.arena) this.arena.safetyEnvelope.visible = this.arenaMode;
                };
            }

            const btnGhosts = document.getElementById("toggleGhosts");
            if (btnGhosts) {
                btnGhosts.onclick = () => {
                    this.ghostMode = !this.ghostMode;
                    this.addLog(`[SYSTEM] IMAGINATION GHOSTS: ${this.ghostMode ? "ON" : "OFF"}`);
                };
            }
        }
        
        window.addEventListener("resize", () => {
            this.camera.aspect = window.innerWidth / window.innerHeight;
            this.camera.updateProjectionMatrix();
            this.renderer.setSize(window.innerWidth, window.innerHeight);
            this.composer.setSize(window.innerWidth, window.innerHeight);
        });
    }

    async loadTrace() {
        try {
            const res = await fetch("/data/trench-trace.json");
            if (!res.ok) throw new Error("Trace file not found on server");
            const data = await res.json();
            this.currentTrace = data.trace || data;
            
            const scrubber = document.getElementById("scrubber");
            if (scrubber) scrubber.max = this.currentTrace.length - 1;
            this.addLog("[GOKU] TRACE LOADED. READY FOR REPLAY.");
        } catch (e) {
            this.showError("DATA LOAD FAILED: " + e.message);
        }
    }

    addLog(msg) {
        const logPanel = document.getElementById("goku-logs");
        if (!logPanel) return;
        const entry = document.createElement("div");
        entry.className = "log-entry";
        entry.textContent = `[${new Date().toLocaleTimeString()}] ${msg}`;
        logPanel.prepend(entry);
        if (logPanel.children.length > 10) logPanel.lastChild.remove();
    }

    showError(msg) {
        const banner = document.getElementById("errorBanner");
        if (!banner) { console.error(msg); return; }
        banner.textContent = msg;
        banner.style.display = "block";
        banner.style.color = "#ff0000";
    }

    animate(now) {
        requestAnimationFrame((t) => this.animate(t));
        
        if (this.isPlaying && this.currentTrace) {
            this.syncFrame();
            this.frameIndex = (this.frameIndex + 1) % this.currentTrace.length;
            
            const scrubber = document.getElementById("scrubber");
            if (scrubber) scrubber.value = this.frameIndex;
        }

        if (this.controls) this.controls.update();
        if (this.waterfall) this.waterfall.update(now * 0.001);
        
        if (this.arena && this.currentTrace) {
            const frame = this.currentTrace[this.frameIndex];
            this.arena.update(frame);
            if (this.ghostMode) {
                // Imagination trajectory is drawn in arena.update
            } else if (this.arena.trajectoryLine) {
                this.arena.trajectoryLine.visible = false;
            }
        }
        
        if (this.inspektor) {
            this.inspektor.update(this.currentTrace ? this.currentTrace[this.frameIndex] : null);
        }

        this.composer.render();
    }

    syncFrame() {
        const frame = this.currentTrace[this.frameIndex];
        if (!frame) return;

        // X-Wing
        if (frame.xwing) {
            this.xwingMesh.position.set(frame.xwing.position.x, frame.xwing.position.y, frame.xwing.position.z);
        }

        this.syncEntities(frame.ties || [], this.meshes.ties, "tie");
        this.syncEntities(frame.torpedoes || [], this.meshes.torpedoes, "torp");

        // UI Sovereign Hud Sync
        this.updatePill("framePill", String(frame.frame).padStart(4, "0"));
        this.updatePill("ehalPill", (frame.e_hal || 0.884).toFixed(3));
    }

    updatePill(id, val) {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
    }

    syncEntities(data, meshMap, type) {
        const seen = new Set();
        data.forEach(ent => {
            seen.add(ent.id);
            let mesh = meshMap.get(ent.id);
            if (!mesh) {
                const geo = type === "tie" ? new THREE.BoxGeometry(4, 4, 4) : new THREE.SphereGeometry(1, 8, 8);
                const mat = new THREE.MeshStandardMaterial({ color: type === "tie" ? 0xff3e3e : 0xffff00 });
                mesh = new THREE.Mesh(geo, mat);
                meshMap.set(ent.id, mesh);
                this.swarmGroup.add(mesh);
            }
            mesh.position.set(ent.position.x, ent.position.y, ent.position.z);
            mesh.visible = !ent.destroyed;
        });

        // Cleanup
        meshMap.forEach((mesh, id) => {
            if (!seen.has(id)) {
                this.swarmGroup.remove(mesh);
                meshMap.delete(id);
            }
        });
    }
}

// Global start
window.CinematicDeck = new CinematicDeck();

// renderer/app/components/TrainingArena.js
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.165.0/build/three.module.js";
import { predictNextStep } from "../core/UniversalPhysicsKernel.js";

export class TrainingArena {
    constructor(scene) {
        this.scene = scene;
        this.ghosts = new Map(); // Store ghost entities for "Imagination"
        
        // Safety Envelope (Verifiable Safety Layer)
        const envelopeGeo = new THREE.IcosahedronGeometry(25, 2);
        const envelopeMat = new THREE.MeshBasicMaterial({
            color: 0x00ff88,
            wireframe: true,
            transparent: true,
            opacity: 0.1
        });
        this.safetyEnvelope = new THREE.Mesh(envelopeGeo, envelopeMat);
        this.scene.add(this.safetyEnvelope);
        
        this.predictionHorizon = 30; // 30 frames of imagination
    }

    update(currentState) {
        if (!currentState) return;

        // 1. Sync Safety Envelope to X-Wing
        this.safetyEnvelope.position.copy(currentState.xwing.position);
        
        // 2. Pulse Opacity based on E_hal (Mocking E_hal for now)
        const e_hal = currentState.e_hal || 1.0;
        this.safetyEnvelope.material.opacity = 0.05 + (1.0 - e_hal) * 0.4;
        this.safetyEnvelope.material.color.setHex(e_hal < 0.2 ? 0xff3300 : 0x00ff88);

        // 3. Render Imagination Ghosting
        this.renderImagination(currentState);
    }

    renderImagination(rootState) {
        let ghostState = { ...rootState };
        const points = [];
        
        for (let i = 0; i < this.predictionHorizon; i++) {
            ghostState = predictNextStep(ghostState);
            points.push(new THREE.Vector3(ghostState.xwing.position.x, ghostState.xwing.position.y, ghostState.xwing.position.z));
        }

        // Update Trajectory Line
        if (this.trajectoryLine) {
            this.scene.remove(this.trajectoryLine);
        }
        const lineGeo = new THREE.BufferGeometry().setFromPoints(points);
        const lineMat = new THREE.LineBasicMaterial({ 
            color: 0x00f2ff, 
            transparent: true, 
            opacity: 0.3 
        });
        this.trajectoryLine = new THREE.Line(lineGeo, lineMat);
        this.scene.add(this.trajectoryLine);
    }
}

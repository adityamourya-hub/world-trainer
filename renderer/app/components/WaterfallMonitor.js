// renderer/app/components/WaterfallMonitor.js
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.165.0/build/three.module.js";
import { WATERFALL_FRAGMENT_SHADER, SPECTRAL_VERTEX_SHADER } from "../shaders/SolidDarkShaders.js";

export class WaterfallMonitor {
    constructor(scene, position = { x: -80, y: 40, z: 0 }) {
        this.dataSize = 128;
        this.historySize = 128;
        this.dataArray = new Uint8Array(this.dataSize * this.historySize);
        
        const geo = new THREE.PlaneGeometry(60, 40);
        this.texture = new THREE.DataTexture(
            this.dataArray, 
            this.dataSize, 
            this.historySize, 
            THREE.RedFormat
        );
        
        this.material = new THREE.ShaderMaterial({
            uniforms: {
                time: { value: 0 },
                tData: { value: this.texture }
            },
            vertexShader: SPECTRAL_VERTEX_SHADER,
            fragmentShader: WATERFALL_FRAGMENT_SHADER,
            transparent: true,
            side: THREE.DoubleSide
        });

        this.mesh = new THREE.Mesh(geo, this.material);
        this.mesh.position.set(position.x, position.y, position.z);
        this.mesh.rotation.y = Math.PI / 4;
        scene.add(this.mesh);
    }

    update(time, telemetryData) {
        this.material.uniforms.time.value = time;
        
        // Push new line of data (Simplified simulation of RF/Spectroscopic density)
        const newLine = new Uint8Array(this.dataSize);
        for(let i=0; i<this.dataSize; i++) {
            newLine[i] = Math.random() * 255 * (Math.sin(i * 0.1 + time) * 0.5 + 0.5);
        }

        // Shift history
        this.dataArray.set(this.dataArray.subarray(this.dataSize));
        this.dataArray.set(newLine, this.dataSize * (this.historySize - 1));
        
        this.texture.needsUpdate = true;
    }
}

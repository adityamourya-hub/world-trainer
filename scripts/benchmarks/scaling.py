# scripts/benchmarks/scaling.py
import time
import psutil
import os
from rend.sdk.vector_env import RendVectorEnv

def run_scalability_test(num_envs=256):
    print("UI SOVEREIGN ONLINE — INITIATING SCALABILITY STRESS TEST...")
    print(f"[TEST] TARGET: {num_envs} PARALLEL ENVS")
    
    start_time = time.time()
    
    try:
        # Initialize Vectorized Environments
        v_env = RendVectorEnv(num_envs=num_envs)
        v_env.reset()
        
        process = psutil.Process(os.getpid())
        mem_mb = process.memory_info().rss / (1024 * 1024)
        
        # Measure Throughput
        steps = 50
        step_start = time.time()
        for i in range(steps):
            actions = [[0.1, 0.1, False]] * num_envs
            import numpy as np
            v_env.step(np.array(actions))
            
            if i % 10 == 0:
                print(f" STEP {i:02} | MEM: {mem_mb:.1f}MB | STATUS: ACTIVE")

        total_time = time.time() - step_start
        fps = (steps * num_envs) / total_time
        
        print("\n[RESULT] SCALABILITY REPORT")
        print(f"[RESULT] TOTAL_FPS: {fps:.2f} transitions/sec")
        print(f"[RESULT] PERFORMANCE_DENSITY: {fps/num_envs:.2f} fps/env")
        print(f"[RESULT] MEMORY_FOOTPRINT: {mem_mb:.1f} MB")
        
        if fps > 1000:
            print("[RESULT] STATUS: VERIFIED — HIGH-THROUGHPUT RL PIPELINE ACTIVE.")
    except Exception as e:
        print(f"[RESULT] FAILED: {str(e)}")

if __name__ == "__main__":
    run_scalability_test()

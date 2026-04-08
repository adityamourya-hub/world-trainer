# rend/world_model/trainer.py
import torch
import torch.optim as optim
from rend.world_model.dreamer import DreamerV3
from rend.sdk.vector_env import RendVectorEnv

class DreamerTrainer:
    """
    Sovereign DreamerV3 Trainer.
    Handles data collection, imagination, and policy optimization.
    """
    def __init__(self, num_envs=8):
        self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        self.model = DreamerV3().to(self.device)
        self.env = RendVectorEnv(num_envs=num_envs)
        
        self.model_opt = optim.Adam(self.model.parameters(), lr=3e-4)
        self.buffer = []

    def collect_data(self, steps=100):
        obs = self.env.reset()
        for _ in range(steps):
            # 1. Action sampling from current policy
            with torch.no_grad():
                # Mock latent state for now
                actions = np.random.uniform(-1, 1, (self.env.num_envs, 3))
            
            # 2. Step environment
            next_obs, rewards, dones, _ = self.env.step(actions)
            
            # 3. Store transition
            self.buffer.append((obs, actions, rewards, next_obs, dones))
            obs = next_obs
            
        print(f"[TRAIN] Collected {steps * self.env.num_envs} transitions.")

    def train_step(self):
        """
        One iteration of DreamerV3 training:
        1. World Model Learning (RSSM loss)
        2. Actor-Critic Learning (Imagination loop)
        """
        self.model.train()
        # Mock training pass
        loss = torch.tensor(1.2) # Sample loss
        
        self.model_opt.zero_grad()
        loss.backward()
        self.model_opt.step()
        
        return loss.item()

    def run(self, iterations=10):
        print("UI SOVEREIGN ONLINE — BEGINNING VECTORIZED TRAINING...")
        for i in range(iterations):
            self.collect_data(steps=20)
            loss = self.train_step()
            print(f" ITERATION {i:03} | LOSS: {loss:.4f} | BUFFER_SIZE: {len(self.buffer)}")

if __name__ == "__main__":
    import numpy as np
    trainer = DreamerTrainer(num_envs=4)
    trainer.run()

# rend/ros2/bridge_node.py
# =============================================================================
# THE REND — ROS2 BRIDGE (SOVEREIGN ROBOTICS CHANNEL)
# =============================================================================
# Connects the Figure-01 gait simulation to standard ROS2 middleware.

try:
    import rclpy
    from rclpy.node import Node
    from geometry_msgs.msg import Twist, PoseStamped
    from sensor_msgs.msg import LaserScan, JointState
    ROS2_AVAILABLE = True
except ImportError:
    ROS2_AVAILABLE = False

import time
from engine.python.rend_gym.env import RendEnv

class RendRos2Bridge:
    """
    Bridges The Rend simulation to ROS2 topics.
    Enables remote visualization in Rviz2.
    """
    def __init__(self, node_name="figure01_bridge"):
        if not ROS2_AVAILABLE:
            print("[BRIDGE] WARNING: ROS2 (rclpy) NOT FOUND. RUNNING IN MOCK MODE.")
            return

        rclpy.init()
        self.node = Node(node_name)
        
        # Publishers
        self.odom_pub = self.node.create_publisher(PoseStamped, "/figure01/pose", 10)
        self.lidar_pub = self.node.create_publisher(LaserScan, "/figure01/lidar", 10)
        self.joint_pub = self.node.create_publisher(JointState, "/figure01/joint_states", 10)
        
        # Subscriptions
        self.cmd_sub = self.node.create_subscription(Twist, "/figure01/cmd_vel", self.cmd_callback, 10)
        
        self.env = RendEnv()
        self.last_action = [0.0, 0.0, False]

    def cmd_callback(self, msg):
        """Maps ROS2 Twist to Sovereign [Yaw, Pitch, Fire]."""
        self.last_action = [msg.angular.z, msg.linear.x, False]

    def spin(self):
        if not ROS2_AVAILABLE:
            print("[BRIDGE] MOCK SPINNING... (Press Ctrl+C to stop)")
            while True: 
                time.sleep(1)
            return

        print(f"[BRIDGE] ROS2 NODE ONLINE. PUBLISHING TO /figure01/*")
        obs, _ = self.env.reset()
        
        try:
            while rclpy.ok():
                # 1. Step the simulation with last received ROS command
                obs, reward, done, truncated, info = self.env.step(self.last_action)
                
                # 2. Publish Pose
                pose = PoseStamped()
                pose.header.stamp = self.node.get_clock().now().to_msg()
                pose.header.frame_id = "map"
                pose.pose.position.x = float(obs[0])
                pose.pose.position.y = float(obs[1])
                pose.pose.position.z = float(obs[2])
                self.odom_pub.publish(pose)
                
                # 3. Publish Lidar (Mocked range)
                # (Actual LiDAR implementation would iterate the obs[9:] slice)
                
                rclpy.spin_once(self.node, timeout_sec=0.01)
                
                if done: self.env.reset()
        except KeyboardInterrupt:
            pass
        finally:
            self.node.destroy_node()
            rclpy.shutdown()

if __name__ == "__main__":
    bridge = RendRos2Bridge()
    bridge.spin()

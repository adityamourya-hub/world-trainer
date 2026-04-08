package main

import (
	"flag"
	"math"
	"time"

	"github.com/g3n/engine/app"
	"github.com/g3n/engine/camera"
	"github.com/g3n/engine/core"
	"github.com/g3n/engine/geometry"
	"github.com/g3n/engine/graphic"
	"github.com/g3n/engine/light"
	"github.com/g3n/engine/material"
	"github.com/g3n/engine/math32"
	"github.com/g3n/engine/renderer"

	"the-rend/engine/go/pkg/sim"
)

func main() {
	seed := flag.Int("seed", 42, "seed value")
	ties := flag.Int("ties", 8, "tie count")
	flag.Parse()

	// Create application and root scene node
	a := app.App()
	scene := core.NewNode()

	// Add camera
	cam := camera.NewPerspective(1.33, 0.1, 5000, 60, 0)
	cam.SetPosition(0, 80, 200)
	scene.Add(cam)

	// Add lights
	ambient := light.NewAmbient(&math32.Color{R: 0.5, G: 0.7, B: 1.0}, 0.3)
	scene.Add(ambient)

	key := light.NewDirectional(&math32.Color{R: 0.6, G: 0.8, B: 1.0}, 1.2)
	key.SetPosition(120, 180, 40)
	scene.Add(key)

	// Simulation state
	simulation := sim.NewSimulation(*seed, *ties)

	// Mesh mappings
	xwingMaterial := material.NewStandard(&math32.Color{R: 0.7, G: 0.9, B: 1.0})
	xwingMaterial.SetEmissiveColor(&math32.Color{R: 0.2, G: 0.3, B: 0.4})
	xwingGeom := geometry.NewCone(3.5, 10, 8, 1, true)
	xwingMesh := graphic.NewMesh(xwingGeom, xwingMaterial)
	xwingMesh.SetRotation(math32.Pi/2, 0, 0)
	scene.Add(xwingMesh)

	tieMeshes := make(map[int]*graphic.Mesh)
	torpedoMeshes := make(map[int]*graphic.Mesh)
	obstacleMeshes := make(map[int]*graphic.Mesh)

	// Simple materials for efficiency
	tieMaterial := material.NewStandard(&math32.Color{R: 1.0, G: 0.3, B: 0.4})
	torpedoMaterial := material.NewStandard(&math32.Color{R: 0.5, G: 1.0, B: 1.0})
	obstacleMaterial := material.NewStandard(&math32.Color{R: 0.3, G: 0.4, B: 0.6})

	// Add obstacles initially
	for _, obs := range simulation.Obstacles {
		geom := geometry.NewSphere(float64(math.Max(3, float64(obs.Radius)*0.35)), 8, 8)
		mesh := graphic.NewMesh(geom, obstacleMaterial)
		mesh.SetPosition(float32(obs.Position.X), float32(obs.Position.Y), float32(obs.Position.Z))
		scene.Add(mesh)
		obstacleMeshes[obs.ID] = mesh
	}

	// Simulation loop hook
	a.Run(func(renderer *renderer.Renderer, deltaTime time.Duration) {
		// Set background color each frame (or handled by Gls)
		a.Gls().ClearColor(0.01, 0.01, 0.04, 1.0)

		// Step simulation (60fps fixed step)
		sim.Step(simulation, 1.0/60.0)

		// Sync X-Wing
		xw := simulation.XWing
		xwingMesh.SetPosition(float32(xw.Position.X), float32(xw.Position.Y), float32(xw.Position.Z))

		// Camera follow logic (Lerp)
		targetPos := math32.Vector3{
			X: float32(xw.Position.X),
			Y: float32(xw.Position.Y + 28),
			Z: float32(xw.Position.Z - 90), // Following from behind
		}
		camPos := cam.Position()
		camPos.Lerp(&targetPos, 0.05)
		cam.SetPositionVec(&camPos)
		cam.LookAt(&math32.Vector3{X: float32(xw.Position.X), Y: float32(xw.Position.Y), Z: float32(xw.Position.Z + 30)}, &math32.Vector3{X: 0, Y: 1, Z: 0})

		// Sync TIEs
		seenTies := make(map[int]bool)
		for _, tie := range simulation.Ties {
			seenTies[tie.ID] = true
			mesh, ok := tieMeshes[tie.ID]
			if !ok {
				geom := geometry.NewCube(4)
				mesh = graphic.NewMesh(geom, tieMaterial)
				scene.Add(mesh)
				tieMeshes[tie.ID] = mesh
			}
			mesh.SetPosition(float32(tie.Position.X), float32(tie.Position.Y), float32(tie.Position.Z))
			mesh.SetRotation(float32(tie.Rotation.X), float32(tie.Rotation.Y), float32(tie.Rotation.Z))
			mesh.SetVisible(!tie.Destroyed)
		}

		// Sync Torpedoes
		seenTorps := make(map[int]bool)
		for _, torp := range simulation.Torpedoes {
			seenTorps[torp.ID] = true
			mesh, ok := torpedoMeshes[torp.ID]
			if !ok {
				geom := geometry.NewSphere(1.6, 10, 10)
				mesh = graphic.NewMesh(geom, torpedoMaterial)
				scene.Add(mesh)
				torpedoMeshes[torp.ID] = mesh
			}
			mesh.SetPosition(float32(torp.Position.X), float32(torp.Position.Y), float32(torp.Position.Z))
		}

		// Cleanup old torpedoes
		for id, mesh := range torpedoMeshes {
			if !seenTorps[id] {
				scene.Remove(mesh)
				delete(torpedoMeshes, id)
			}
		}

		// Render the scene
		renderer.Render(scene, cam)
	})
}

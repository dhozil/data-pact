<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { Vector2, Scene, PerspectiveCamera, WebGLRenderer, AmbientLight, PointLight, Group, Mesh, IcosahedronGeometry, MeshPhysicalMaterial, MeshBasicMaterial, TorusGeometry, MeshStandardMaterial, SphereGeometry, BufferGeometry, BufferAttribute, Points, PointsMaterial, Raycaster } from 'three'

const canvas = ref(null)
const unavailable = ref(false)
const nodes = [
  { id: 'source', label: 'Source record', position: [-1.72, 0.96, 0.16], color: 0xb7f26b },
  { id: 'license', label: 'License terms', position: [1.83, 0.55, 0.32], color: 0x8bd5b0 },
  { id: 'purpose', label: 'Declared purpose', position: [0.2, -1.8, 0.48], color: 0xe7a16c },
]
const emit = defineEmits(['select'])
let renderer
let observer
let pointer = new Vector2(2, 2)
let raycaster
let targets = []
let scene
let camera
let root
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
let detachListeners = () => {}
onBeforeUnmount(() => {
  renderer?.setAnimationLoop(null)
  observer?.disconnect()
  detachListeners()
  scene?.traverse((object) => {
    object.geometry?.dispose()
    if (Array.isArray(object.material)) object.material.forEach((material) => material.dispose())
    else object.material?.dispose()
  })
  renderer?.dispose()
})

onMounted(() => {
  const element = canvas.value
  scene = new Scene()
  camera = new PerspectiveCamera(38, 1, 0.1, 50)
  camera.position.set(0, 0, 7.6)
  try {
    renderer = new WebGLRenderer({ canvas: element, alpha: true, antialias: true, powerPreference: 'low-power' })
  } catch {
    unavailable.value = true
    return
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6))
  renderer.setClearColor(0x000000, 0)
  scene.add(new AmbientLight(0xc8ead2, 2.1))
  const key = new PointLight(0xb7f26b, 24, 20)
  key.position.set(3, 3, 5)
  scene.add(key)
  const rim = new PointLight(0x4c9e86, 18, 18)
  rim.position.set(-4, -1, -2)
  scene.add(rim)

  root = new Group()
  scene.add(root)
  const shell = new Mesh(
    new IcosahedronGeometry(1.25, 2),
    new MeshPhysicalMaterial({ color: 0x173b33, metalness: 0.48, roughness: 0.23, transparent: true, opacity: 0.72, transmission: 0.08, clearcoat: 0.85 })
  )
  root.add(shell)
  const wire = new Mesh(
    new IcosahedronGeometry(1.285, 2),
    new MeshBasicMaterial({ color: 0xb7f26b, wireframe: true, transparent: true, opacity: 0.35 })
  )
  root.add(wire)

  const ringMaterial = new MeshBasicMaterial({ color: 0x9dcab0, transparent: true, opacity: 0.48 })
  for (let i = 0; i < 3; i += 1) {
    const ring = new Mesh(new TorusGeometry(1.72 + i * 0.23, 0.006, 8, 140), ringMaterial.clone())
    ring.rotation.set(0.8 + i * 0.66, 0.3 + i * 0.7, i * 0.37)
    root.add(ring)
  }

  targets = nodes.map((spec) => {
    const group = new Group()
    group.position.set(...spec.position)
    const node = new Mesh(new SphereGeometry(0.095, 24, 24), new MeshStandardMaterial({ color: spec.color, emissive: spec.color, emissiveIntensity: 0.8, roughness: 0.26 }))
    const halo = new Mesh(new TorusGeometry(0.16, 0.008, 8, 40), new MeshBasicMaterial({ color: spec.color, transparent: true, opacity: 0.65 }))
    halo.rotation.x = 0.8
    group.add(node, halo)
    group.userData = spec
    root.add(group)
    return group
  })

  ringMaterial.dispose()

  const dustGeometry = new BufferGeometry()
  const dustPositions = new Float32Array(330 * 3)
  for (let i = 0; i < 330; i += 1) {
    const radius = 2.2 + Math.random() * 2
    const angle = Math.random() * Math.PI * 2
    dustPositions[i * 3] = Math.cos(angle) * radius
    dustPositions[i * 3 + 1] = (Math.random() - 0.5) * 5.2
    dustPositions[i * 3 + 2] = (Math.random() - 0.5) * 3.8
  }
  dustGeometry.setAttribute('position', new BufferAttribute(dustPositions, 3))
  scene.add(new Points(dustGeometry, new PointsMaterial({ color: 0x8aaf98, size: 0.018, transparent: true, opacity: 0.55 })))

  raycaster = new Raycaster()
  const resize = () => {
    const { width, height } = element.getBoundingClientRect()
    if (!width || !height) return
    camera.aspect = width / height
    camera.position.z = width < 520 ? 11.5 : width < 900 ? 8.6 : 7.6
    camera.updateProjectionMatrix()
    renderer.setSize(width, height, false)
  }
  observer = new ResizeObserver(resize)
  observer.observe(element.parentElement)
  resize()

  const onMove = (event) => {
    const rect = element.getBoundingClientRect()
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
  }
  const onLeave = () => { pointer.set(2, 2) }
  const onClick = (event) => {
    onMove(event)
    scene.updateMatrixWorld(true)
    raycaster.setFromCamera(pointer, camera)
    const hit = raycaster.intersectObjects(targets, true)[0]
    if (hit) emit('select', hit.object.parent.userData)
  }
  element.addEventListener('pointermove', onMove)
  element.addEventListener('pointerleave', onLeave)
  element.addEventListener('click', onClick)
  detachListeners = () => {
    element.removeEventListener('pointermove', onMove)
    element.removeEventListener('pointerleave', onLeave)
    element.removeEventListener('click', onClick)
  }
  const tick = () => {
    if (!reducedMotion.matches) {
      root.rotation.y += 0.0019
      root.rotation.x = Math.sin(performance.now() * 0.00018) * 0.075
      root.position.y = Math.sin(performance.now() * 0.00042) * 0.055
      if (Math.abs(pointer.x) <= 1) root.rotation.y += pointer.x * 0.0007
    }
    raycaster.setFromCamera(pointer, camera)
    element.style.cursor = raycaster.intersectObjects(targets, true).length ? 'pointer' : 'grab'
    renderer.render(scene, camera)
  }
  renderer.setAnimationLoop(tick)
})
</script>

<template>
  <canvas v-show="!unavailable" ref="canvas" class="data-orbit-canvas" aria-label="3D map of dataset source, license and purpose. Use the buttons below to explore." />
  <p v-if="unavailable" class="scene-fallback">Explore the permission record using the controls below.</p>
  <div class="scene-node-controls" aria-label="Explore the permission map">
    <button v-for="node in nodes" :key="node.id" @click="emit('select', node)">{{ node.label }}</button>
  </div>
</template>

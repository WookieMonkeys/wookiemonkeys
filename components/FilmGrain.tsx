'use client'

import { useEffect, useRef } from 'react'
import { useTheme } from './ThemeProvider'
import styles from './FilmGrain.module.css'

// Largest opacity of one grain, from 0 to 1.
const INTENSITY = 0.1
// Share of INTENSITY that the light theme gets. Film shows most of its grain in dark areas.
const LIGHT_THEME_SHARE = 0.25
// Width of one grain in CSS pixels.
const GRAIN_SIZE = 1.3
// New grain patterns per second.
const PATTERNS_PER_SECOND = 8.4

const VERTEX = `
attribute vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}`

// Draws light and dark grains with transparency between them, so the page shows through.
const FRAGMENT = `
precision highp float;
uniform float uSeed;
uniform float uAmount;
uniform float uSize;

float hash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}

void main() {
  vec2 cell = floor(gl_FragCoord.xy / uSize);
  float grain = hash(vec3(cell, uSeed)) + hash(vec3(cell.yx + 17.0, uSeed + 7.0)) - 1.0;
  float alpha = abs(grain) * uAmount;
  gl_FragColor = vec4(vec3(step(0.0, grain)) * alpha, alpha);
}`

function compile(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null
}

// An animated film grain layer over the whole page. It renders nothing where WebGL is unavailable.
// With overIntro, the layer sits above the intro sequence. Otherwise it sits above the page only.
export default function FilmGrain({ overIntro = false }: { overIntro?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const { theme } = useTheme()
  const amountRef = useRef(INTENSITY)
  amountRef.current = theme === 'light' ? INTENSITY * LIGHT_THEME_SHARE : INTENSITY

  useEffect(() => {
    const canvas = canvasRef.current
    const gl = canvas?.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false })
    if (!canvas || !gl) return

    const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX)
    const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT)
    const program = gl.createProgram()
    if (!vertex || !fragment || !program) return
    gl.attachShader(program, vertex)
    gl.attachShader(program, fragment)
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return
    gl.useProgram(program)

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    const aPos = gl.getAttribLocation(program, 'aPos')
    gl.enableVertexAttribArray(aPos)
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0)

    const uSeed = gl.getUniformLocation(program, 'uSeed')
    const uSize = gl.getUniformLocation(program, 'uSize')
    const uAmount = gl.getUniformLocation(program, 'uAmount')

    let seed = 1
    function draw() {
      gl!.uniform1f(uSeed, seed)
      gl!.uniform1f(uAmount, amountRef.current)
      gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4)
    }

    function fit() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas!.width = Math.max(1, Math.round(canvas!.clientWidth * dpr))
      canvas!.height = Math.max(1, Math.round(canvas!.clientHeight * dpr))
      gl!.viewport(0, 0, canvas!.width, canvas!.height)
      gl!.uniform1f(uSize, GRAIN_SIZE * dpr)
      draw()
    }
    const observer = new ResizeObserver(fit)
    observer.observe(canvas)
    fit()

    // A visitor who asks for reduced motion gets one still pattern.
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0
    let lastPattern = 0
    function loop(now: number) {
      if (now - lastPattern >= 1000 / PATTERNS_PER_SECOND) {
        lastPattern = now
        seed = (seed % 997) + 1
        draw()
      }
      raf = requestAnimationFrame(loop)
    }
    if (!still) raf = requestAnimationFrame(loop)

    return () => {
      cancelAnimationFrame(raf)
      observer.disconnect()
    }
  }, [])

  const className = overIntro ? `${styles.grain} ${styles.overIntro}` : styles.grain
  return <canvas ref={canvasRef} className={className} aria-hidden="true" />
}

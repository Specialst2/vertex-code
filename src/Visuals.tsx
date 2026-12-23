import { useState } from 'react'
import { XIcon, CaretRightIcon } from '@phosphor-icons/react'
import { Modal } from './controls'

export async function reference(file: File) {
  if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 12 * 1024 * 1024)
    throw new Error('Choose a PNG or JPEG under 12 MiB.')
  const image = await createImageBitmap(file)
  try {
    const scale = Math.min(1, 1600 / Math.max(image.width, image.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.width * scale))
    canvas.height = Math.max(1, Math.round(image.height * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Image preview unavailable.')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.9)
  } finally {
    image.close()
  }
}

export function Images({
  images,
  previous,
  remove,
}: {
  images?: string[]
  previous?: string
  remove?: (i: number) => void
}) {
  const [selected, select] = useState<number>()
  const [compare, toggle] = useState(false)
  if (!images?.length) return null
  const current = selected === undefined ? null : images[selected]
  const other = selected ? images[selected - 1] : previous
  return (
    <div className="image-strip">
      {images.map((url, i) => (
        <div key={i} className="image-frame">
          <button
            className="image-open"
            aria-label={'View image ' + (i + 1)}
            onClick={() => {
              select(i)
              toggle(false)
            }}
          >
            <img alt={'Reference ' + (i + 1)} src={url} loading="lazy" />
          </button>
          {remove && (
            <button
              className="image-remove"
              aria-label={'Remove image ' + (i + 1)}
              onClick={() => remove(i)}
            >
              <XIcon size={12} />
            </button>
          )}
        </div>
      ))}
      {current && (
        <Modal title={compare ? 'Compare images' : 'Image preview'} close={() => select(undefined)}>
          <div className="image-viewer">
            {compare && other && (
              <figure>
                <img src={other} alt="Previous view" />
                <figcaption>Previous</figcaption>
              </figure>
            )}
            <figure>
              <img src={current} alt="Selected view" />
              {compare && <figcaption>Selected</figcaption>}
            </figure>
          </div>
          {other && (
            <button className="secondary" aria-pressed={compare} onClick={() => toggle(!compare)}>
              {compare ? 'Show selected only' : 'Compare with previous'}
            </button>
          )}
        </Modal>
      )}
    </div>
  )
}

type Point = number[]
type Overlap = { method: string; hits: { path: string; solid: boolean }[]; truncated: boolean }
type Measurement = {
  path: string
  status: string
  center?: Point
  size?: Point
  orientation?: Point
  min?: Point
  max?: Point
  distance?: number
  relative?: Point
  aligned?: Point
  overlap?: Overlap
}
export type Scene = {
  objects?: Measurement[]
  camera?: { position: Point; forward: Point; fov: number }
  region?: Overlap
  view?: { position?: Point; lookAt?: Point }
}
function coords(p?: Point) {
  return Array.isArray(p) ? p.map((n) => Number(Number(n).toFixed(2))).join(', ') : '—'
}
function Hits({ data }: { data: Overlap }) {
  return (
    <div>
      Intersections by {data.method} · {data.hits.length}
      {data.truncated ? ' +' : ''}
      {data.hits.map((hit, i) => (
        <code className="block" key={i}>
          {hit.path} · {hit.solid ? 'solid' : 'non-solid'}
        </code>
      ))}
    </div>
  )
}
export function Measurements({ scene }: { scene: Scene }) {
  const objects = Array.isArray(scene.objects) ? scene.objects : []
  const count = objects.length
  return (
    <details className="measurements">
      <summary>
        <CaretRightIcon size={12} className="caret" />
        Scene details{count > 0 ? ' · ' + count + (count === 1 ? ' object' : ' objects') : ''}
        {scene.region ? ' · ' + scene.region.hits.length + ' in region' : ''}
      </summary>
      {scene.view?.position && (
        <div>
          Capture · {coords(scene.view.position)} → {coords(scene.view.lookAt)}
        </div>
      )}
      {scene.camera && (
        <div>
          Studio camera · {coords(scene.camera.position)} · {scene.camera.fov}°
        </div>
      )}
      {scene.region && <Hits data={scene.region} />}
      {objects.map((row, i) => (
        <section key={i}>
          <strong>{row.path}</strong>
          {row.size ? (
            <>
              <div>Size · {coords(row.size)} studs</div>
              <div>
                Center · {coords(row.center)} · Rotation · {coords(row.orientation)}°
              </div>
              <div>
                Bounds · {coords(row.min)} → {coords(row.max)}
              </div>
              {row.relative && (
                <div>
                  From first · {coords(row.relative)} · {row.distance?.toFixed(2)} studs
                </div>
              )}
              {row.aligned && <div>Offset point · {coords(row.aligned)}</div>}
              {row.overlap && <Hits data={row.overlap} />}
            </>
          ) : (
            <div>{row.status === 'present' ? 'No measurable bounds' : row.status}</div>
          )}
        </section>
      ))}
    </details>
  )
}

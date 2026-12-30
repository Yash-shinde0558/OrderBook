import type { View } from './api'
/** Just enough STOMP to listen. Connects again by itself, slower each time. */
export function listen(onView: (v: View) => void, onState: (live: boolean) => void): () => void {
  let ws: WebSocket | null = null, tries = 0, stopped = false, timer = 0, beat = 0
  const frame = (command: string, headers: Record<string, string>) => ws!.send(`${command}\n${Object.entries(headers).map(([k, v]) => `${k}:${v}`).join('\n')}\n\n\0`)
  const connect = () => {
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`, ['v12.stomp'])
    ws.onopen = () => frame('CONNECT', { 'accept-version': '1.2', host: location.host, 'heart-beat': '20000,0' })
    ws.onmessage = ({ data }: MessageEvent<string>) => {
      if (data.startsWith('CONNECTED')) { tries = 0; frame('SUBSCRIBE', { id: 'all', destination: '/topic/market/*' }); beat = window.setInterval(() => ws?.readyState === 1 && ws.send('\n'), 20000); onState(true) }
      else if (data.startsWith('MESSAGE')) onView(JSON.parse(data.slice(data.indexOf('\n\n') + 2, data.lastIndexOf('\0'))) as View)
    }
    ws.onclose = () => { clearInterval(beat); onState(false); if (!stopped) timer = window.setTimeout(connect, Math.min(15000, 500 * 2 ** tries++)) }
  }
  connect()
  return () => { stopped = true; clearTimeout(timer); clearInterval(beat); ws?.close() }
}

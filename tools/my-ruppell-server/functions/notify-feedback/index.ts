// 피드백이 도착했다고 회원에게 이메일로 알리는 서버 함수. 헤드 코치만 부를 수 있다.
// Resend 열쇠는 Supabase 비밀 칸(RESEND_API_KEY)에만 있다. 받는 주소는 데이터베이스가 정한다(화면에서 주소를 넘길 수 없다).
import { createClient } from 'npm:@supabase/supabase-js@2'

const SB_URL = 'https://vcsnnrpdjowrcnbqelde.supabase.co'
const SB_KEY = 'sb_publishable_Ge0HurJfJ1meghmb2yDLMw_d0dCDEji' // 공개용 키
const ORIGINS = ['http://localhost:5183', 'https://ruppell.kr']
const FROM = 'RUPPELL <no-reply@ruppell.kr>'

function cors(req: Request) {
  const o = req.headers.get('origin') || ''
  return {
    'Access-Control-Allow-Origin': ORIGINS.includes(o) ? o : ORIGINS[1],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  }
}

Deno.serve(async (req) => {
  const h = cors(req)
  if (req.method === 'OPTIONS') return new Response('ok', { headers: h })
  const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...h, 'Content-Type': 'application/json' } })
  try {
    const auth = req.headers.get('Authorization') || ''
    const sb = createClient(SB_URL, SB_KEY, { global: { headers: { Authorization: auth } } })
    const { video } = await req.json()
    if (typeof video !== 'string' || !/^[0-9a-f-]{36}$/.test(video)) return json({ error: 'bad request' }, 400)

    // 헤드 코치가 아니거나 피드백을 아직 안 보낸 영상이면 여기서 막힌다.
    const { data: rows, error } = await sb.rpc('admin_video_notify', { p_video: video })
    if (error) return json({ error: 'not allowed' }, 403)
    const key = Deno.env.get('RESEND_API_KEY')
    if (!key) return json({ error: 'mail not ready' }, 503)

    let sent = 0
    for (const r of rows || []) {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: FROM, to: [r.email],
          subject: '[RUPPELL] 피드백이 도착했습니다',
          text: `${r.student} 강습생의 "${r.title}" 영상에 헤드 코치의 피드백이 도착했습니다.\n\nMY RUPPELL에 로그인하면 볼 수 있습니다.\n\n이 메일은 보내기 전용입니다.\nRUPPELL BMX TEAM`,
        }),
      })
      if (res.ok) sent++
    }
    return json({ sent, total: (rows || []).length })
  } catch (_e) {
    return json({ error: 'server' }, 500)
  }
})

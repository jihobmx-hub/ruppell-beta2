// 영상 올리기·보기 주소를 잠깐만 쓸 수 있게 내어 주는 서버 함수.
// R2 열쇠는 Supabase 비밀 칸(R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY)에만 있고 화면으로 나가지 않는다.
// 누가 무엇을 볼 수 있는지는 데이터베이스 잠금 규칙(RLS)이 정한다: 여기서는 부른 사람 자격 그대로 영상을 찾아본다.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { AwsClient } from 'npm:aws4fetch@1'

const SB_URL = 'https://vcsnnrpdjowrcnbqelde.supabase.co'
const SB_KEY = 'sb_publishable_Ge0HurJfJ1meghmb2yDLMw_d0dCDEji' // 공개용 키
const R2_BASE = 'https://0af59b510843b13bbe6e497cd32c0081.r2.cloudflarestorage.com/ruppell-videos/'
const ORIGINS = ['http://localhost:5183', 'https://ruppell.kr']
const TYPES: Record<string, string> = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' }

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
    const { data: u } = await sb.auth.getUser(auth.replace(/^Bearer\s+/i, ''))
    if (!u || !u.user) return json({ error: 'login' }, 401)

    const { action, video, kind, type, dl } = await req.json()
    if (typeof video !== 'string' || !/^[0-9a-f-]{36}$/.test(video) || !['orig', 'fb'].includes(kind)) return json({ error: 'bad request' }, 400)

    // 잠금 규칙 때문에 내 강습생의 영상이거나 헤드 코치일 때만 찾아진다.
    const { data: v } = await sb.from('videos').select('id,student_id,file_key,fb_file_key').eq('id', video).maybeSingle()
    if (!v) return json({ error: 'not found' }, 404)
    const { data: admin } = await sb.rpc('is_admin')

    const id = Deno.env.get('R2_ACCESS_KEY_ID'), secret = Deno.env.get('R2_SECRET_ACCESS_KEY')
    if (!id || !secret) return json({ error: 'storage not ready' }, 503)
    const r2 = new AwsClient({ accessKeyId: id, secretAccessKey: secret, service: 's3', region: 'auto' })

    if (action === 'put') {
      const ext = TYPES[type]
      if (!ext) return json({ error: 'type' }, 400)
      // 원본은 회원이 한 번만, 고친 영상은 헤드 코치만 올린다.
      if (kind === 'orig' && (admin === true || v.file_key)) return json({ error: 'not allowed' }, 403)
      if (kind === 'fb' && admin !== true) return json({ error: 'not allowed' }, 403)
      const key = `${v.student_id}/${v.id}/${kind}.${ext}`
      const signed = await r2.sign(new Request(R2_BASE + key + '?X-Amz-Expires=900', { method: 'PUT', headers: { 'Content-Type': type } }), { aws: { signQuery: true, allHeaders: true } })
      return json({ url: signed.url, key })
    }
    if (action === 'get') {
      const key = kind === 'orig' ? v.file_key : v.fb_file_key
      if (!key) return json({ error: 'no file' }, 404)
      const signed = await r2.sign(new Request(R2_BASE + key + '?X-Amz-Expires=3600' + (dl === true ? '&response-content-disposition=attachment' : '')), { aws: { signQuery: true } })
      return json({ url: signed.url })
    }
    return json({ error: 'bad request' }, 400)
  } catch (_e) {
    return json({ error: 'server' }, 500)
  }
})

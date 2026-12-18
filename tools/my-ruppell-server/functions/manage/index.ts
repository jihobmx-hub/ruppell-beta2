// 지우기 서버 함수: 기간 지난 영상 지우기(purge), 강습생 삭제(del_student), 탈퇴(leave).
// 누가 무엇을 지울 수 있는지는 데이터베이스 함수가 정한다. 여기서는 R2 파일을 지우고 그 함수를 부른다.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { AwsClient } from 'npm:aws4fetch@1'

const SB_URL = 'https://vcsnnrpdjowrcnbqelde.supabase.co'
const SB_KEY = 'sb_publishable_Ge0HurJfJ1meghmb2yDLMw_d0dCDEji' // 공개용 키
const R2_BASE = 'https://0af59b510843b13bbe6e497cd32c0081.r2.cloudflarestorage.com/ruppell-videos/'
const ORIGINS = ['http://localhost:5183', 'https://ruppell.kr']

function cors(req: Request) {
  const o = req.headers.get('origin') || ''
  return {
    'Access-Control-Allow-Origin': ORIGINS.includes(o) ? o : ORIGINS[1],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  }
}
function secretKey(): string | null {
  try {
    const o = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}')
    const k = o.default || Object.values(o)[0]
    if (typeof k === 'string' && k) return k
  } catch (_e) { /* 아래로 */ }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || null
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
    const id = Deno.env.get('R2_ACCESS_KEY_ID'), secret = Deno.env.get('R2_SECRET_ACCESS_KEY')
    if (!id || !secret) return json({ error: 'storage not ready' }, 503)
    const r2 = new AwsClient({ accessKeyId: id, secretAccessKey: secret, service: 's3', region: 'auto' })
    // 파일을 다 지웠을 때만 true. 하나라도 실패하면 기록을 지우지 않는다(파일만 남는 일을 막는다).
    const wipe = async (rows: { file_key: string | null; fb_file_key: string | null }[]) => {
      let ok = true
      for (const r of rows) for (const k of [r.file_key, r.fb_file_key]) {
        if (!k) continue
        const res = await r2.fetch(R2_BASE + k, { method: 'DELETE' })
        if (!res.ok && res.status !== 404) ok = false
      }
      return ok
    }
    const { action, student } = await req.json()

    if (action === 'purge') {
      const { data, error } = await sb.rpc('admin_purge_list')
      if (error) return json({ error: 'not allowed' }, 403)
      if (!data.length) return json({ purged: 0 })
      if (!(await wipe(data))) return json({ error: 'storage' }, 502)
      const { data: n, error: e2 } = await sb.rpc('admin_purge_done', { p_ids: data.map((x: { id: string }) => x.id) })
      if (e2) return json({ error: 'server' }, 500)
      return json({ purged: n })
    }
    if (action === 'del_student') {
      if (typeof student !== 'string' || !/^[0-9a-f-]{36}$/.test(student)) return json({ error: 'bad request' }, 400)
      const { data, error } = await sb.rpc('admin_student_files', { p_id: student })
      if (error) return json({ error: 'not allowed' }, 403)
      if (!(await wipe(data))) return json({ error: 'storage' }, 502)
      const { error: e2 } = await sb.rpc('admin_delete_student', { p_id: student })
      if (e2) return json({ error: 'server' }, 500)
      return json({ ok: true })
    }
    if (action === 'leave') {
      const { data: admin } = await sb.rpc('is_admin')
      if (admin === true) return json({ error: 'not allowed' }, 403)
      const { data, error } = await sb.rpc('my_files')
      if (error) return json({ error: 'server' }, 500)
      if (!(await wipe(data))) return json({ error: 'storage' }, 502)
      const { error: e2 } = await sb.rpc('leave_delete')
      if (e2) return json({ error: 'server' }, 500)
      // 로그인 계정 자체를 지운다. 이 열쇠는 Supabase 가 서버에 넣어 두는 것이라 밖으로 나가지 않는다.
      let account = false
      const sk = secretKey()
      if (sk) {
        const adm = createClient(SB_URL, sk, { auth: { persistSession: false, autoRefreshToken: false } })
        const { error: e3 } = await adm.auth.admin.deleteUser(u.user.id)
        account = !e3
      }
      return json({ ok: true, account })
    }
    return json({ error: 'bad request' }, 400)
  } catch (_e) {
    return json({ error: 'server' }, 500)
  }
})

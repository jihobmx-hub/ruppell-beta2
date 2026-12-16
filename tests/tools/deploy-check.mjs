// 올리기 스크립트(tools/deploy.sh) 검사. 실제 깃허브에는 연결하지 않는다: 임시 폴더에 "가짜 깃허브"(로컬 bare 저장소)를 만들어 거기서만 돌린다.
//   node tests/tools/deploy-check.mjs            지금 작업 폴더의 tools/deploy.sh 를 검사
//   node tests/tools/deploy-check.mjs --old REV  그 커밋의 tools/deploy.sh 로 같은 상황을 돌려 본다(고치기 전 재현용)
// npm 은 가짜(바로 "5 passed" 를 찍는 스크립트)로 바꿔 끼운다. 여기서 보는 것은 "올리기 전 점검이 제대로 멈추는가"이지 테스트 자체가 아니다.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const oldRev = process.argv.includes('--old') ? process.argv[process.argv.indexOf('--old') + 1] : null;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ruppell-deploy-'));
const pathKey = Object.keys(process.env).find(k => k.toLowerCase() === 'path');
const ID = ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', '-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false'];
const git = (cwd, ...a) => execFileSync('git', [...ID, ...a], { cwd, stdio: 'pipe' }).toString();
const sh = s => execFileSync('bash', ['-c', s], { stdio: 'pipe' }).toString().trim();

// 가짜 npm, 그리고 ls-files 만 실패하는 가짜 git
const stubNpm = path.join(tmp, 'stub-npm'), stubGit = path.join(tmp, 'stub-git');
fs.mkdirSync(stubNpm); fs.mkdirSync(stubGit);
fs.writeFileSync(path.join(stubNpm, 'npm'), '#!/bin/bash\necho "  5 passed (1.0s)"\n', { mode: 0o755 });
const realGit = sh('command -v git');
fs.writeFileSync(path.join(stubGit, 'git'), '#!/bin/bash\nfor a in "$@"; do if [ "$a" = "ls-files" ]; then echo "fatal: (검사용) ls-files 실패" >&2; exit 128; fi; done\nexec "' + realGit + '" "$@"\n', { mode: 0o755 });

// 가짜 깃허브 만들기: 지금 작업 폴더의 build.sh · src · index.html · tools/deploy.sh 를 main 에 담는다
const seed = path.join(tmp, 'seed'), origin = path.join(tmp, 'origin.git');
fs.mkdirSync(seed);
git(seed, 'init', '-q', '-b', 'main');
for (const f of ['build.sh', 'index.html', '.gitignore', '.gitattributes']) fs.copyFileSync(path.join(ROOT, f), path.join(seed, f));
fs.cpSync(path.join(ROOT, 'src'), path.join(seed, 'src'), { recursive: true });
fs.mkdirSync(path.join(seed, 'tools')); fs.mkdirSync(path.join(seed, 'video'));
fs.writeFileSync(path.join(seed, 'tools', 'deploy.sh'), oldRev ? execFileSync('git', ['show', oldRev + ':tools/deploy.sh'], { cwd: ROOT }) : fs.readFileSync(path.join(ROOT, 'tools', 'deploy.sh')));
if (oldRev) fs.writeFileSync(path.join(seed, 'build.sh'), execFileSync('git', ['show', oldRev + ':build.sh'], { cwd: ROOT }));
fs.writeFileSync(path.join(seed, 'video', 'readme.txt'), 'x\n');
if (oldRev) execFileSync('bash', ['build.sh'], { cwd: seed, stdio: 'pipe' });
git(seed, 'add', '-A'); git(seed, 'commit', '-q', '-m', 'seed');
git(tmp, 'clone', '-q', '--bare', seed, origin);

let no = 0; const rows = [];
function scenario(name, want, make, opt = {}){
  const dir = path.join(tmp, 's' + (++no));
  git(tmp, 'clone', '-q', origin, dir);
  const commit = m => { git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', m); };
  make(dir, commit);
  const before = git(dir, 'status', '--porcelain'), head = git(dir, 'rev-parse', 'HEAD');
  const env = { ...process.env, [pathKey]: [...(opt.badGit ? [stubGit] : []), stubNpm, process.env[pathKey]].join(path.delimiter), SKIP_VIDEO_TEST: '1' };
  let code = 0, out = '';
  try { out = execFileSync('bash', ['tools/deploy.sh', ...(opt.go ? ['--go'] : [])], { cwd: dir, env, stdio: 'pipe' }).toString(); } catch (e) { code = e.status; out = String(e.stdout || '') + String(e.stderr || ''); }
  const after = git(dir, 'status', '--porcelain');
  const idx = path.join(dir, 'index.html'), idxState = !fs.existsSync(idx) ? '없음' : fs.statSync(idx).size === 0 ? '빈 파일(0바이트)' : '있음';
  const why = (out.match(/멈췄습니다: (.*)/) || [])[1] || (out.match(/점검을 모두 통과했습니다|올렸습니다|올릴 것이 없습니다/) || ['(알 수 없음)'])[0];
  const stopped = code !== 0, pushed = git(origin, 'rev-parse', 'main') !== git(seed, 'rev-parse', 'HEAD');
  const untouched = before === after && git(dir, 'rev-parse', 'HEAD') === head;
  const okRow = (want === 'stop' ? stopped : !stopped) && untouched && !pushed && (opt.check ? opt.check({ dir, out, idxState }) : true);
  rows.push({ no, name, want: want === 'stop' ? '멈춤' : '통과', got: stopped ? '멈춤' : '통과', why: why.slice(0, 90), 작업폴더: untouched ? '그대로' : '바뀜', index: idxState, 가짜깃허브: pushed ? '올라감' : '그대로', ok: okRow });
}
const write = (dir, rel, text) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); };
const KEY = 'AI' + 'za' + 'B'.repeat(35);          // 구글 API 키 "모양"만 흉내 낸 글자(진짜 키가 아니다. 이 파일이 검사에 걸리지 않게 나눠 적는다)

scenario('아무 문제 없는 커밋 1개', 'pass', (d, c) => { write(d, 'video/readme.txt', 'y\n'); c('ok'); });
scenario('중간 커밋에 영상을 넣었다가 다음 커밋에서 지움', 'stop', (d, c) => { write(d, 'video/a.mp4', 'fake'); c('add video'); fs.rmSync(path.join(d, 'video/a.mp4')); c('remove video'); });
scenario('중간 커밋에 비밀 키 모양을 넣었다가 다음 커밋에서 지움', 'stop', (d, c) => { write(d, 'video/k.js', 'const k = "' + KEY + '";\n'); c('add key'); write(d, 'video/k.js', 'const k = "";\n'); c('remove key'); });
scenario('이름에 빈칸·한글이 든 영상 파일이 지금 들어 있음', 'stop', (d, c) => { write(d, 'video/학생 영상 1.MP4', 'fake'); c('add'); });
scenario('index.html 이 저장소에 없음', 'stop', (d, c) => { fs.rmSync(path.join(d, 'index.html')); c('no index'); }, { check: r => r.idxState === '없음' });
scenario('src 를 고치고 index.html 을 다시 만들지 않음', 'stop', (d, c) => { fs.appendFileSync(path.join(d, 'src/styles.css'), '\n.zz{color:red}\n'); c('stale'); });
scenario('파일 목록 읽기(git ls-files)가 실패함', 'stop', (d, c) => { write(d, 'video/readme.txt', 'y\n'); c('ok'); }, { badGit: true });
scenario('커밋하지 않은 변경이 있음', 'stop', (d, c) => { write(d, 'video/readme.txt', 'y\n'); c('ok'); write(d, 'video/readme.txt', 'z\n'); });
scenario('main 이 아닌 브랜치에서 --go', 'stop', (d, c) => { git(d, 'checkout', '-q', '-b', 'work'); write(d, 'video/readme.txt', 'y\n'); c('ok'); }, { go: true });
scenario('영상 분석을 고쳤는데 실제 영상 테스트 없이 --go', 'stop', (d, c) => { write(d, 'video/readme.txt', 'y\n'); c('ok'); }, { go: true });

console.log((oldRev ? '고치기 전(' + oldRev + ')' : '지금') + ' tools/deploy.sh · bash ' + sh('echo $BASH_VERSION'));
for (const r of rows) console.log(JSON.stringify(r));
const bad = rows.filter(r => !r.ok);
console.log(bad.length ? '기대와 다른 상황 ' + bad.length + '개: ' + bad.map(r => r.no).join(', ') : '상황 ' + rows.length + '개 모두 기대대로');
fs.rmSync(tmp, { recursive: true, force: true });
process.exit(!oldRev && bad.length ? 1 : 0);

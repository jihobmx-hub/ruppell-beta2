# 측정 결과 요약 보기:  python tests/tools/show.py before after
import json, sys
for lab in sys.argv[1:]:
    r = json.load(open('measurements/quality-%s.json' % lab, encoding='utf-8'))
    print('=====', lab)
    for n, c in r['cases'].items():
        s = c['source']; print(n, '| 원본 %dx%d %sfps %d장 %sMbps | 분석 %ss' % (s['width'], s['height'], s['fps'], s['frames'], s['bitrateMbps'], c.get('analyzeSec')))
        for k, v in c['saves'].items():
            if 'error' in v: print('   ', k, '실패', str(v['error'])[:160]); continue
            ps = [x['psnr'] for x in v.get('psnr', []) if x.get('psnr')]
            sv = v.get('saved') or {}
            print('   ', k.ljust(14), '%dx%d %sfps %d장(고유 %d) 섞임 %d 빠짐 %d 겹침 %d %sMbps %sMB %ss 메모리 %sMB' % (v['width'], v['height'], v['avgFps'], v['frames'], v['uniqueFrames'], v['blended'], v['skipped'], v['repeated'], v['bitrateMbps'], v['sizeMB'], v['saveSec'], v['peakMB']), ('PSNR %.1f' % (sum(ps)/len(ps))) if ps else '', ('바로풀기' if sv.get('direct') else ('넘기기(' + str(sv.get('how')) + ')')) if 'direct' in sv else '')

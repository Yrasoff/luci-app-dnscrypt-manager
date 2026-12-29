"""Offline updater checks with fake downloads, JSON filter and package manager."""
import pathlib, subprocess, tempfile, hashlib, os, json
P=pathlib.Path
base=P('luci-app-dnscrypt-manager/root/usr/libexec')
with tempfile.TemporaryDirectory() as tmp:
    root=P(tmp)
    def script(name,s):
        f=root/name
        f.write_text('#!/bin/sh\n'+s);f.chmod(0o755)
    script('jsonfilter', """python3 -c 'import json,sys; print(json.loads(sys.argv[1])[sys.argv[2][2:]])' "$2" "$4" """)
    script('wget', """case "$6" in
      https://raw.githubusercontent.com/Yrasoff/luci-app-dnscrypt-manager/channels/*.txt) cp "$D/${6##*/}" "$5";;
      https://github.com/Yrasoff/luci-app-dnscrypt-manager/releases/download/v*/luci-app-dnscrypt-manager-*.apk) cp "$D/file" "$5";;
      *) exit 1;; esac""")
    script('apk', """if [ "$1" = version ]; then echo "$CMP";else echo "current=$VERSION" > "$D/receipt"; fi""")
    src=(base/'rpcd/dnscrypt-manager-update').read_text()
    script('update',src.replace('/usr/libexec/dnscrypt-manager/common.sh',str((base/'dnscrypt-manager/common.sh').resolve())).replace('/usr/libexec/rpcd/dnscrypt-manager-update',str(root/'receipt')).replace('pkg=luci-app-dnscrypt-manager','LOCK="$D/lock"; PENDING="$D/pending"; pkg=luci-app-dnscrypt-manager'))
    h=hashlib.sha256(b'package').hexdigest()
    def call(channel,version='',digest=h,cmp='>'):
        env=dict(os.environ,D=tmp,PATH=tmp+':'+os.environ['PATH'],VERSION=version,CMP=cmp)
        return json.loads(subprocess.check_output([root/'update','call','install' if version else 'check'],input=json.dumps(dict(channel=channel,version=version,digest=digest)),text=True,env=env))
    assert call('../bad')['error']=='channel'
    (root/'beta.txt').write_text('none\n')
    assert call('beta')['status']=='empty'
    for channel,v in [('stable','1.2.3'),('beta','1.2.4-beta.2')]:
        (root/(channel+'.txt')).write_text(v+'\n'+h+'  luci-app-dnscrypt-manager-'+v.replace('-beta.','_beta')+'-r1.apk\n')
        assert call(channel)['version']==v
        assert call(channel,v,cmp='<')['error']=='changed'
        assert call(channel,v,digest='0'*64)['error']=='changed'
        (root/'file').write_bytes(b'bad')
        assert call(channel,v)['error']=='checksum'
        assert not (root/'receipt').exists()
        (root/'file').write_bytes(b'package')
        assert call(channel,v)['status']=='installed'
        (root/'receipt').unlink()
    (root/'stable.txt').write_bytes((root/'beta.txt').read_bytes())
    assert call('stable')['error']=='index'
    print('Updater checks passed')

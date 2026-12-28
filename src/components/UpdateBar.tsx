// 新しいバージョンが出たときのお知らせ（PWA）
import { useEffect } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { toast } from '../lib/store.ts';

export default function UpdateBar() {
  const { needRefresh: [needRefresh, setNeedRefresh], offlineReady: [offlineReady, setOfflineReady], updateServiceWorker } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      // 開いたままでも1時間ごとに新しい版を確認する
      if (reg) setInterval(() => { void reg.update(); }, 60 * 60 * 1000);
    }
  });
  // はじめて保存できたときは、短いお知らせだけ出す
  useEffect(() => { if (offlineReady) { toast('電波がなくても使えるようになりました'); setOfflineReady(false); } }, [offlineReady, setOfflineReady]);
  if (needRefresh) return (
    <div className="update-bar" role="status">
      <span>新しいバージョンがあります</span>
      <button type="button" className="btn sm primary" onClick={() => { void updateServiceWorker(true); }}>更新する</button>
      <button type="button" className="btn sm ghost" onClick={() => setNeedRefresh(false)}>あとで</button>
    </div>
  );
  return null;
}

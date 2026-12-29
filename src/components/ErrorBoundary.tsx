// 画面の一部でエラーが起きても、アプリ全体が真っ白にならないようにする
import { Component, type ReactNode } from 'react';
import { logError } from '../lib/errors.ts';

export default class ErrorBoundary extends Component<{ children: ReactNode; name?: string }, { err: Error | null }> {
  state = { err: null as Error | null };
  static getDerivedStateFromError(err: Error) { return { err }; }
  componentDidCatch(err: Error) { logError(err, 'page:' + (this.props.name || '')); }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div className="card err-card" role="alert">
        <h2>この画面で問題が起きました</h2>
        <p>保存したデータは消えていません。もう一度開くか、ページを読み込み直してください。内容は「設定」の「エラーの記録」に残っています。</p>
        <div className="btn-row">
          <button type="button" className="btn primary" onClick={() => this.setState({ err: null })}>もう一度開く</button>
          <button type="button" className="btn ghost" onClick={() => location.reload()}>読み込み直す</button>
        </div>
      </div>
    );
  }
}

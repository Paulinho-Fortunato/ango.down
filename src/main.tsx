import React from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowDown, ArrowDownToLine, ArrowRight, AudioLines, Check, CheckCircle2,
  ChevronDown, CircleHelp, ExternalLink, Headphones, Link2, LoaderCircle,
  ShieldCheck, Sparkles, Waves, X,
} from 'lucide-react';
import './styles.css';

type Format = 'mp3' | 'm4a' | 'wav' | 'opus';
type Phase = 'idle' | 'working' | 'success' | 'error';
type HistoryEntry = { name: string; format: Format; time: string };

const formatOptions: { id: Format; label: string; detail: string }[] = [
  { id: 'mp3', label: 'MP3', detail: 'Universal' },
  { id: 'm4a', label: 'M4A', detail: 'Compacto' },
  { id: 'wav', label: 'WAV', detail: 'Sem perdas' },
  { id: 'opus', label: 'OPUS', detail: 'Leve' },
];

function readHistory(): HistoryEntry[] {
  try { return JSON.parse(localStorage.getItem('ango-history') || '[]').slice(0, 3); }
  catch { return []; }
}

function App() {
  const [url, setUrl] = React.useState('');
  const [format, setFormat] = React.useState<Format>('mp3');
  const [confirmed, setConfirmed] = React.useState(false);
  const [phase, setPhase] = React.useState<Phase>('idle');
  const [error, setError] = React.useState('');
  const [bytes, setBytes] = React.useState(0);
  const [serviceReady, setServiceReady] = React.useState<boolean | null>(null);
  const [history, setHistory] = React.useState<HistoryEntry[]>(readHistory);
  const [copied, setCopied] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const busy = phase === 'working';

  React.useEffect(() => {
    let active = true;
    fetch('/api/health').then((res) => res.json()).then((data) => {
      if (active) setServiceReady(Boolean(data.ready));
    }).catch(() => { if (active) setServiceReady(false); });
    return () => { active = false; };
  }, []);

  const pasteLink = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) { setUrl(text.trim()); setError(''); inputRef.current?.focus(); }
    } catch {
      inputRef.current?.focus();
    }
  };

  const download = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError('');
    setBytes(0);
    setPhase('working');

    try {
      const response = await fetch('/api/download', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ url: url.trim(), format, confirmRights: confirmed }),
      });

      if (!response.ok) {
        let message = 'Não foi possível preparar esse áudio. Confira o link e tente mais uma vez.';
        try { message = (await response.json()).error || message; } catch { /* readable fallback */ }
        throw new Error(message);
      }
      if (!response.body) throw new Error('O navegador não conseguiu receber o arquivo. Tente novamente.');

      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let received = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        received += value.byteLength;
        setBytes(received);
      }
      if (!received) throw new Error('O arquivo chegou vazio. Confira se o vídeo está disponível.');

      const blob = new Blob(chunks as BlobPart[], { type: response.headers.get('content-type') || 'audio/mpeg' });
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = `ango-down.${format}`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);

      const entry: HistoryEntry = { name: `Faixa do YouTube`, format, time: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) };
      const next = [entry, ...history].slice(0, 3);
      setHistory(next);
      localStorage.setItem('ango-history', JSON.stringify(next));
      setPhase('success');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Algo saiu do ritmo. Tente novamente.');
      setPhase('error');
    }
  };

  const useAnother = () => {
    setPhase('idle'); setUrl(''); setError(''); setBytes(0); setConfirmed(false);
    inputRef.current?.focus();
  };

  const isValidYouTube = (() => {
    try {
      const host = new URL(url).hostname.replace(/^www\./, '');
      return ['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be'].includes(host);
    } catch { return false; }
  })();

  const copyUrl = async () => {
    if (!url.trim()) return;
    try {
      await navigator.clipboard.writeText(url.trim());
      setCopied(true); window.setTimeout(() => setCopied(false), 1400);
    } catch { setError('Não consegui copiar o link.'); }
  };

  return (
    <main className="site-shell">
      <header className="topbar">
        <a className="brand" href="#inicio" aria-label="ango.down — início">
          <span className="brand-symbol"><AudioLines size={20} strokeWidth={2.4} /></span>
          <span className="brand-word">ango<span>.</span>down</span>
        </a>
        <nav className="top-nav" aria-label="Navegação principal">
          <a href="#como-funciona">Como funciona</a>
          <a href="#seguranca">Uso responsável</a>
        </nav>
        <a className="top-status" href="#status-servico">
          <span className={`status-dot ${serviceReady === false ? 'status-dot-muted' : ''}`} />
          <span>{serviceReady === null ? 'Conectando' : serviceReady ? 'Pronto para tocar' : 'Serviço em configuração'}</span>
          <ArrowRight size={14} />
        </a>
      </header>

      <section className="hero" id="inicio">
        <div className="hero-copy">
          <div className="edition-line"><span className="mini-spark"><Sparkles size={13} /></span> SUA MÚSICA, DO SEU JEITO</div>
          <h1>Leva o som<br /><span>com você.</span></h1>
          <p className="hero-deck">Cole um link do YouTube e prepare uma faixa para ouvir offline. Rápido, simples, no seu ritmo.</p>
          <div className="hero-stats" aria-label="Sobre o serviço">
            <div className="hero-stat"><span className="stat-icon"><Headphones size={16} /></span><span>Áudio sem distrações</span></div>
            <div className="hero-stat"><span className="stat-icon"><ShieldCheck size={16} /></span><span>Você escolhe o formato</span></div>
          </div>
        </div>

        <div className="disc-art" aria-label="Ilustração de um disco e ondas sonoras">
          <div className="sun-disc" />
          <div className="orbit orbit-one" /><div className="orbit orbit-two" />
          <div className="vinyl">
            <div className="vinyl-label"><span>ango</span><small>SIDE A · 33⅓ RPM</small><i /></div>
            <span className="groove groove-a" /><span className="groove groove-b" /><span className="groove groove-c" />
          </div>
          <div className="art-wave wave-a"><span /><span /><span /><span /><span /><span /><span /><span /><span /></div>
          <div className="art-wave wave-b"><span /><span /><span /><span /><span /><span /><span /><span /><span /></div>
          <span className="art-note note-one">♪</span><span className="art-note note-two">♫</span>
          <div className="art-caption"><span>01 / 04</span><span>PLAY IT YOUR WAY</span></div>
        </div>
      </section>

      <section className="workbench" aria-label="Baixar áudio">
        <div className="workbench-top">
          <div>
            <div className="section-kicker"><span className="led" /> ESTÚDIO DE ÁUDIO</div>
            <h2>Qual é o link?</h2>
            <p className="workbench-intro">A gente cuida do resto — é só colar abaixo.</p>
          </div>
          <span className="workbench-mark">A / 01</span>
        </div>

        {phase === 'success' ? (
          <div className="success-panel" role="status">
            <span className="success-icon"><CheckCircle2 size={25} /></span>
            <div className="success-copy"><strong>Pronto. O download começou.</strong><span>Seu arquivo {format.toUpperCase()} já está a caminho.</span></div>
            <button className="text-action" type="button" onClick={useAnother}>Baixar outro <ArrowRight size={15} /></button>
          </div>
        ) : (
          <form onSubmit={download}>
            <label className="field-label" htmlFor="video-url">LINK DO YOUTUBE</label>
            <div className={`url-field ${phase === 'error' ? 'url-field-error' : ''}`}>
              <Link2 className="url-icon" size={19} aria-hidden="true" />
              <input
                ref={inputRef}
                id="video-url"
                type="url"
                inputMode="url"
                autoComplete="url"
                placeholder="https://youtube.com/watch?v=..."
                value={url}
                onChange={(event) => { setUrl(event.target.value); if (phase === 'error') setPhase('idle'); setError(''); }}
                disabled={busy}
                aria-describedby="url-hint form-error"
                required
              />
              {url && <button className="icon-button clear-button" type="button" onClick={() => { setUrl(''); inputRef.current?.focus(); }} aria-label="Limpar link"><X size={16} /></button>}
              <button className="paste-button" type="button" onClick={pasteLink} disabled={busy}><span>{copied ? 'Copiado' : 'Colar link'}</span><ArrowDownToLine size={15} /></button>
            </div>
            <div className="field-foot" id="url-hint">
              <span>{url ? (isValidYouTube ? <><Check size={13} /> Link do YouTube reconhecido</> : <><CircleHelp size={13} /> Confira se o link começa com youtube.com</>) : 'Aceitamos links de vídeos públicos do YouTube.'}</span>
              <button type="button" className="tiny-link" onClick={copyUrl} disabled={!url.trim()}>{copied ? 'Copiado!' : 'Copiar'} <ExternalLink size={12} /></button>
            </div>

            <div className="format-row">
              <div className="format-heading"><span className="field-label">FORMATO DE SAÍDA</span><span className="format-note">Escolha o seu</span></div>
              <div className="format-options" role="radiogroup" aria-label="Formato de áudio">
                {formatOptions.map((item) => (
                  <button
                    key={item.id}
                    id={`format-${item.id}`}
                    type="button"
                    role="radio"
                    aria-checked={format === item.id}
                    className={`format-option ${format === item.id ? 'format-selected' : ''}`}
                    onClick={() => setFormat(item.id)}
                    onKeyDown={(event) => {
                      if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(event.key)) return;
                      event.preventDefault();
                      const current = formatOptions.findIndex((option) => option.id === item.id);
                      const direction = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
                      const next = formatOptions[(current + direction + formatOptions.length) % formatOptions.length];
                      setFormat(next.id);
                      document.getElementById(`format-${next.id}`)?.focus();
                    }}
                    disabled={busy}
                  >
                    <span className="format-name">{item.label}</span><span className="format-detail">{item.detail}</span>
                  </button>
                ))}
              </div>
            </div>

            <label className="permission-check">
              <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} disabled={busy} />
              <span className="check-box"><Check size={13} /></span>
              <span>Tenho autorização para baixar e usar este conteúdo.</span>
            </label>

            <div className="action-row">
              <button className="download-button" type="submit" disabled={busy || !url.trim() || !confirmed}>
                {busy ? <><LoaderCircle className="spin" size={18} /> Preparando áudio…</> : <><span>Baixar áudio</span><ArrowDown size={18} /></>}
              </button>
              <span className="action-note"><ShieldCheck size={14} /> Link processado no servidor<br /><small>Máximo de 20 min · 80 MB</small></span>
            </div>
            {phase === 'working' && <div className="progress-line" role="status" aria-live="polite"><span className="progress-shimmer" /><span>{bytes ? `Recebendo arquivo · ${(bytes / (1024 * 1024)).toFixed(1)} MB` : 'Conectando e preparando a faixa…'}</span></div>}
            {phase === 'error' && <div className="error-message" id="form-error" role="alert"><CircleHelp size={16} /><span>{error}</span></div>}
          </form>
        )}
        {phase === 'success' && <div className="success-details"><span>ORIGEM <b>YouTube</b></span><span>FORMATO <b>{format.toUpperCase()}</b></span><span>TAMANHO <b>{(bytes / (1024 * 1024)).toFixed(1)} MB</b></span></div>}
        <div className="workbench-bottom" id="status-servico">
          <span className="secure-note"><ShieldCheck size={14} /> {serviceReady === false ? 'Servidor conectado; conversor precisa de configuração.' : 'O link é usado somente para esta conversão.'}</span>
          <a href="#seguranca">Como protegemos seu uso <ArrowRight size={13} /></a>
        </div>
      </section>

      <section className="below-grid" id="como-funciona">
        <div className="how-block">
          <div className="lower-title"><span>SEM COMPLICAÇÃO</span><h2>Do link ao play.</h2></div>
          <div className="steps">
            <article className="step"><span className="step-index">01</span><div className="step-icon"><Link2 size={18} /></div><h3>Cole o link</h3><p>Use a URL de um vídeo público do YouTube.</p></article>
            <article className="step"><span className="step-index">02</span><div className="step-icon"><Waves size={18} /></div><h3>Escolha o áudio</h3><p>Defina MP3, M4A, WAV ou OPUS.</p></article>
            <article className="step"><span className="step-index">03</span><div className="step-icon"><ArrowDownToLine size={18} /></div><h3>Leva com você</h3><p>Salve e ouça onde e quando quiser.</p></article>
          </div>
        </div>
        <aside className="side-note" id="seguranca">
          <div className="side-note-top"><span className="note-icon"><ShieldCheck size={17} /></span><span>UM TOQUE DE RESPONSABILIDADE</span></div>
          <h3>Respeite quem criou.</h3>
          <p>Baixe apenas conteúdo que você criou, tem autorização para usar ou que esteja disponível para download. O ango.down não contorna conteúdo privado, restrições de acesso ou DRM.</p>
          <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">Termos do YouTube <ExternalLink size={13} /></a>
        </aside>
      </section>

      <footer className="footer">
        <a className="brand footer-brand" href="#inicio"><span className="brand-symbol"><AudioLines size={17} /></span><span className="brand-word">ango<span>.</span>down</span></a>
        <span>Feito para ouvir melhor. <i>© {new Date().getFullYear()}</i></span>
        <a href="#inicio" className="back-top">Voltar ao topo <ChevronDown size={14} className="up-chevron" /></a>
      </footer>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);

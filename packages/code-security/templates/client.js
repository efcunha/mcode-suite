// Editable browser entry. Build with node scripts/build-client.mjs.
// Browser source, distributed directly; the TypeScript build preserves this file.
window.__ModuleLoader__.load({ id: 'dsh-code-security', factory: require => {
        const React = require('react'), { useState, useEffect, useRef, useMemo } = React, h = React.createElement;
        const W = createWorkbenchUI(React, require);
let securityHostContext;
        let locale, sidebar;
        const lang = () => { try {
            return String(locale?.getSnapshot?.().active || '').toLowerCase();
        }
        catch {
            return '';
        } };
        const english = () => lang().startsWith('en');
        const portuguese = () => lang().startsWith('pt');
        const t = (en, pt) => portuguese() ? (pt ?? en) : en;
        const statuses = { completed: ['Completed', 'Concluído'], partial: ['Partial', 'Parcial'], failed: ['Failed', 'Falhou'], 'not-installed': ['Not installed', 'Não instalado'], 'timed-out': ['Timed out', 'Tempo esgotado'], 'not-run': ['Not run', 'Não executado'], running: ['Checking…', 'Verificando…'], cancelled: ['Cancelled', 'Cancelado'] };
        const reasons = { 'executable-missing': ['Executable missing. Install it or set its path.', 'Executável não encontrado. Instale-o ou defina o caminho.'], 'version-check-failed': ['Could not verify the tool version.', 'Não foi possível confirmar a versão da ferramenta.'], 'unsupported-version': ['Unsupported version. Check the installation guide.', 'Versão não suportada. Consulte o guia de instalação.'], 'database-unavailable': ['Offline database unavailable. Download it or choose an online audit.', 'Banco de vulnerabilidades offline indisponível. Baixe-o ou escolha a auditoria online.'], 'invalid-or-truncated-json': ['The result is invalid or too large. Retry with a smaller scope.', 'O resultado está corrompido ou excedeu o limite de saída. Tente novamente com um escopo menor.'], 'incomplete-coverage': ['Some files or results were not checked. This is not a pass.', 'Alguns arquivos ou resultados não foram verificados. Isso não conta como aprovação.'], 'no-eligible-files': ['No eligible files for this engine.', 'Nenhum arquivo elegível para este motor.'], 'no-lockfiles': ['No supported lockfile. Generate a resolved lockfile first.', 'Nenhum lockfile compatível. Gere antes um lockfile resolvido.'], 'no-resolved-packages': ['No resolved dependency versions were extracted.', 'Nenhuma versão de dependência resolvida foi extraída.'], 'execution-failed': ['The tool did not finish. Check its installation and network.', 'A ferramenta não terminou. Verifique a instalação e a rede.'], 'execution-timeout': ['The tool timed out. Retry with a smaller scope.', 'A ferramenta excedeu o tempo limite. Tente novamente com um escopo menor.'], 'snapshot-size-limit': ['The scan size limit was reached. This check is incomplete.', 'O limite de volume da verificação foi atingido. Esta verificação está incompleta.'] };
        const status = s => { const words = statuses[s]; return words ? t(...words) : s; };
        const reason = s => reasons[s] ? t(...reasons[s]) : s;
        const message = value => { const s = String(value || ''); if (s.includes(' / ')) {
            const parts = s.split(' / ');
            if (parts.length >= 3) return portuguese() ? parts[2] : english() ? parts[1] : parts[0];
            return english() ? parts.at(-1) : parts[0];
        } return english() && /[\u3400-\u9fff]/.test(s) ? 'The operation failed. Refresh and try again.' : s; };
        const names = { get builtin(){return t('Built-in rules','Regras embutidas')}, betterleaks: 'Betterleaks', semgrep: 'Semgrep CE', osv: 'OSV-Scanner' };
        const risk = value => ({ critical: t('Critical', 'Crítico'), high: t('High', 'Alto'), medium: t('Medium', 'Médio'), low: t('Low', 'Baixo') }[value] || value);
        const links = { betterleaks: 'https://github.com/betterleaks/betterleaks/releases/tag/v1.9.0', osv: 'https://github.com/google/osv-scanner/releases/tag/v2.7.0', semgrep: 'https://docs.semgrep.dev/getting-started/quickstart-ce' };
        async function action(body, signal) { const response = await fetch(new URL('api/dsh-code-security/workbench', document.baseURI), { method: 'POST', credentials: 'same-origin', cache: 'no-store', signal, headers: { 'content-type': 'application/json', 'x-dsh-security-action': '1' }, body: JSON.stringify(body) }); let value; try {
            value = await response.json();
        }
        catch {
            throw new Error(t('Could not read the response. Check that the plugin is loaded.', 'Não foi possível ler a resposta do serviço. Verifique se o plugin está carregado.'));
        } if (!response.ok || value.ok === false) {
            const err = new Error(message(value.message || t('The operation did not complete.', 'A operação não foi concluída.')));
            err.code = value.code;
            throw err;
        } return value; }
        function Coverage({ rows }) {
            return rows?.length ? h('div', { className: 'secw-coverage' }, rows.map(row => h('div', { key: row.engine, className: 'secw-engine', 'data-dsh-card': '' },
                h('div', { className: 'secw-engine-head' },
                    h('strong', null, names[row.engine] || row.engine),
                    h('span', { className: 'secw-badge', 'data-status': row.status }, status(row.status))),
                row.version ? h('small', null, row.version) : null,
                row.reason ? h('p', { className: 'secw-muted' }, reason(row.reason)) : null))) : null;
        }
        function describeFinding(finding) {
            const category = { '0': ['Injection or dynamic execution', 'Injeção ou execução dinâmica'], '1': ['Deserialization', 'Desserialização'], '2': ['Cryptography', 'Criptografia'], '3': ['Credential exposure', 'Exposição de credenciais'], '4': ['Configuration and permissions', 'Configuração e permissões'], '5': ['Information exposure', 'Exposição de informação'], '6': ['Paths and network', 'Caminhos e rede'] };
            const flows = { 'CWE-78': [['Input reaches a shell command', 'Entrada externa chega a um comando de shell'], ['Request input reaches a shell command. Review input handling and prefer argument arrays.', 'A entrada da requisição chega a um comando de shell. Revise o tratamento da entrada e prefira arrays de argumentos.']], 'CWE-79': [['Input reaches an HTML sink', 'Entrada externa chega a um ponto de escrita em HTML'], ['Request input reaches HTML insertion. Review sanitization and the actual page context.', 'A entrada da requisição chega à inserção em HTML. Revise a sanitização e o contexto real da página.']], 'CWE-89': [['Input reaches SQL text', 'Entrada externa chega ao texto SQL'], ['Request input reaches SQL text. Review query construction and use parameterized values.', 'A entrada da requisição chega ao texto SQL. Revise a construção das consultas e use valores parametrizados.']] };
            const flow = finding.evidence === 'dataflow' ? flows[finding.cwe] : null;
            const title = flow ? t(...flow[0]) : finding.engine === 'betterleaks' ? t('Potential credential exposure', 'Possível exposição de credenciais') : english() && /[\u3400-\u9fff]/.test(finding.title) ? t(...(category[finding.ruleId?.slice(4, 5)] || ['Code pattern', 'Padrão de código'])) : finding.title;
            const detail = flow ? t(...flow[1]) : english() && /[\u3400-\u9fff]/.test(finding.message) ? 'Review the recorded code pattern; it does not by itself prove exploitability.' : finding.message;
            return { title, detail };
        }
        function ExternalLink({ href, children }) {
            return h('a', { className: 'secw-ext-link', href, target: '_blank', rel: 'noopener noreferrer' },
                h('span', null, children),
                h(W.Icon, { name: 'external', size: 13 }));
        }
        function FindingCard({ finding, fresh, copied, onOpen, onCopy }) {
            const { title, detail } = describeFinding(finding);
            return h('article', { className: 'secw-finding-detail', 'data-severity': finding.severity },
                h('h2', { className: 'secw-detail-title', 'data-dsh-editorial-heading': '', 'data-dsh-serif': '' }, title),
                h('div', { className: 'secw-detail-meta' },
                    h('span', { className: 'dsh-wb-tag', 'data-tone': finding.severity }, risk(finding.severity)),
                    h('span', { className: 'dsh-wb-tag', 'data-tone': fresh ? 'warn' : undefined }, fresh ? t('New', 'Novo') : t('Accepted', 'Aceito'))),
                h('p', { className: 'secw-file' }, finding.file + ':' + finding.line),
                h('pre', { className: 'secw-evidence', 'data-dsh-card': '', 'aria-label': t('Redacted evidence', 'Evidência redigida') }, finding.snippet),
                h('section', { className: 'secw-section' },
                    h('h3', null, t('Evidence and explanation', 'Evidência e explicação')),
                    h('p', null, detail),
                    h('p', { className: 'secw-muted' }, finding.ruleId + ' · ' + finding.cwe + ' · ' + t('Confidence: ', 'Confiança: ') + risk(finding.confidence) + ' · ' + (finding.evidence === 'dataflow' ? t('Data-flow evidence', 'Evidência de fluxo de dados') : t('Pattern finding', 'Indicação de padrão'))),
                    h('p', { className: 'secw-muted' }, t('Sources: ', 'Fontes: ') + (finding.sources || [finding.engine || 'builtin']).map(engine => engine === 'builtin' ? t('Built-in rules', 'Regras embutidas') : names[engine] || engine).join(', '))),
                h('section', { className: 'secw-section' },
                    h('h3', null, t('File location', 'Localização do arquivo')),
                    h('p', { className: 'secw-file' }, finding.file + ':' + finding.line),
                    h('div', { className: 'dsh-wb-toolbar' },
                        h(W.Button, { icon: copied ? 'check' : 'copy', copied, onClick: () => onCopy(finding) }, copied ? t('Copied', 'Copiado') : t('Copy location', 'Copiar localização')),
                        h(W.Button, { icon: 'external', onClick: () => onOpen(finding) }, t('Open file', 'Abrir arquivo')),
                        h(SecurityPromptChip, {
                            prompt: t(
                                'Review and fix the security finding at ' + finding.file + ':' + finding.line + ' (' + finding.ruleId + ' / ' + finding.cwe + '), then recheck the same scope',
                                'Revise e corrija a constatação de segurança em ' + finding.file + ':' + finding.line + ' (' + finding.ruleId + ' / ' + finding.cwe + '), depois reverifique o mesmo escopo',
                            ),
                            label: t('Copy fix prompt', 'Copiar instrução de correção'),
                        }))));
        }
        function Workbench({ workbench = false } = {}) {
            const [activeTab, setActiveTab] = useState('findings'), [switchTo, setSwitchTo] = useState(''), [removeOpen, setRemoveOpen] = useState(false), [copiedId, setCopiedId] = useState('');
            const [resultsViewMode, setResultsViewModeState] = useState(() => {
                try {
                    const saved = typeof window !== 'undefined' ? window.localStorage?.getItem('dsh-code-security:view-mode') : null;
                    return saved === 'list' ? 'list' : 'cockpit';
                } catch {
                    return 'cockpit';
                }
            });
            function setResultsViewMode(next) {
                const mode = next === 'list' ? 'list' : 'cockpit';
                setResultsViewModeState(mode);
                try {
                    if (typeof window !== 'undefined') window.localStorage?.setItem('dsh-code-security:view-mode', mode);
                } catch { }
            }
            const controlId = typeof React.useId === 'function' ? React.useId() : 'secw-ctl';
            const [, repaint] = useState(0), [catalog, setCatalog] = useState([]), [id, setId] = useState(''), [data, setData] = useState(null), [settings, setSettings] = useState({ engines: ['builtin'], enginePaths: {} }), [autoCheck, setAutoCheck] = useState(false), [dirty, setDirty] = useState(false), [job, setJob] = useState(null), [result, setResult] = useState(null), [error, setError] = useState(''), [notice, setNotice] = useState(''), [loading, setLoading] = useState(true), [pendingId, setPendingId] = useState(''), [mode, setMode] = useState('none'), [filter, setFilter] = useState('all'), [limit, setLimit] = useState(50);
            const generation = useRef(0), mounted = useRef(true), requests = useRef(new Set()), copyTimer = useRef(null);
            function request(body) { const ctl = new AbortController(); requests.current.add(ctl); return action(body, ctl.signal).finally(() => requests.current.delete(ctl)); }
            async function open(selected, keepResult = false) {
                const seq = ++generation.current;
                if (!keepResult) setError('');
                setLoading(true);
                setPendingId(String(selected));
                try {
                    const value = await request({ operation: 'open', id: selected });
                    if (!mounted.current || seq !== generation.current) return;
                    setId(selected);
                    setData(value);
                    setSettings(value.settings);
                    setAutoCheck(value.workspace.autoCheck);
                    setDirty(false);
                    setLimit(50);
                    if (!keepResult) setResult(null);
                    setJob(value.activeJob || null);
                }
                catch (e) {
                    if (mounted.current && seq === generation.current) {
                        if (e.code === 'workspace_missing') {
                            let nextId = '';
                            setCatalog(prev => {
                                const rest = prev.filter(w => w.id !== selected);
                                nextId = rest[0]?.id || '';
                                return rest;
                            });
                            setId('');
                            setData(null);
                            setJob(null);
                            setResult(null);
                            setError(message(e.message));
                            if (nextId) void open(nextId);
                        } else {
                            setError(message(e.message));
                        }
                    }
                }
                finally {
                    if (mounted.current && seq === generation.current) {
                        setLoading(false);
                        setPendingId('');
                    }
                }
            }
            useEffect(() => {
                mounted.current = true;
                const off = locale?.subscribe?.(() => repaint(n => n + 1));
                request({ operation: 'list' }).then(value => {
                    if (!mounted.current) return;
                    setCatalog(value.workspaces);
                    if (value.workspaces[0]) void open(value.workspaces[0].id);
                    else setLoading(false);
                }).catch(e => {
                    if (mounted.current) {
                        setError(message(e.message));
                        setLoading(false);
                    }
                });
                return () => {
                    mounted.current = false;
                    generation.current++;
                    clearTimeout(copyTimer.current);
                    requests.current.forEach(c => c.abort());
                    off?.();
                };
            }, []);
            useEffect(() => {
                if (removeOpen || switchTo || dirty || job?.status === 'running')
                    return;
                let inflight = false, cancelled = false;
                function syncWorkspaces() {
                    if (cancelled || inflight || !mounted.current || (typeof document !== 'undefined' && document.visibilityState === 'hidden'))
                        return;
                    inflight = true;
                    request({ operation: 'list' }).then(value => {
                        if (cancelled || !mounted.current || !Array.isArray(value?.workspaces))
                            return;
                        const live = value.workspaces;
                        setCatalog(live);
                        if (id && !live.some(w => w.id === id)) {
                            setJob(null);
                            setResult(null);
                            setDirty(false);
                            setNotice(t('The workspace folder no longer exists on disk and was removed from the list.', 'A pasta do workspace não existe mais em disco e foi removida da lista.'));
                            if (live[0]) void open(live[0].id);
                            else { setId(''); setData(null); }
                        } else if (!id && live[0] && !loading) {
                            void open(live[0].id);
                        }
                    }).catch(() => { /* silent background sync */ }).finally(() => {
                        inflight = false;
                    });
                }
                const onFocus = () => syncWorkspaces();
                const onVisibility = () => { if (typeof document === 'undefined' || document.visibilityState !== 'hidden') syncWorkspaces(); };
                if (typeof window !== 'undefined' && window.addEventListener)
                    window.addEventListener('focus', onFocus);
                if (typeof document !== 'undefined' && document.addEventListener)
                    document.addEventListener('visibilitychange', onVisibility);
                const timer = typeof setInterval === 'function' ? setInterval(syncWorkspaces, 8000) : null;
                timer?.unref?.();
                return () => {
                    cancelled = true;
                    if (timer != null && typeof clearInterval === 'function') clearInterval(timer);
                    if (typeof window !== 'undefined' && window.removeEventListener)
                        window.removeEventListener('focus', onFocus);
                    if (typeof document !== 'undefined' && document.removeEventListener)
                        document.removeEventListener('visibilitychange', onVisibility);
                };
            }, [id, loading, removeOpen, switchTo, dirty, job?.status]);
            useEffect(() => {
                if (!job || job.status !== 'running' || !id) return;
                let ended = false, timer;
                const selected = id;
                async function poll() {
                    try {
                        const value = await request({ operation: 'job', id: selected, job: job.id });
                        if (ended || !mounted.current) return;
                        if (value.job.status === 'running') timer = setTimeout(poll, 800);
                        else {
                            setJob(value.job);
                            setResult(value.job.result || null);
                            if (value.job.error) setError(message(value.job.error));
                            void open(selected, true);
                        }
                    }
                    catch (e) {
                        if (!ended && mounted.current) {
                            setError(message(e.message));
                            setJob(null);
                        }
                    }
                }
                timer = setTimeout(poll, 300);
                return () => { ended = true; clearTimeout(timer); };
            }, [job?.id, job?.status, id]);
            const busy = job?.status === 'running', report = data?.report;
            const fresh = useMemo(() => new Set((report?.newFindings || []).map(f => f.id)), [report?.newFindings]);
            const findings = useMemo(() => {
                const list = report?.findings || [];
                if (filter === 'new') return list.filter(f => fresh.has(f.id));
                if (filter === 'critical') return list.filter(f => f.severity === 'critical');
                if (filter === 'high') return list.filter(f => f.severity === 'high');
                if (filter === 'medium') return list.filter(f => f.severity === 'medium');
                if (filter === 'low') return list.filter(f => f.severity === 'low');
                if (filter === 'high-risk') return list.filter(f => ['critical', 'high'].includes(f.severity));
                return list;
            }, [report?.findings, fresh, filter]);
            async function removeCurrentWorkspace() {
                if (!id) return;
                setError(''); setNotice('');
                try {
                    const value = await request({ operation: 'remove-workspace', id });
                    if (!mounted.current) return;
                    const rest = value.workspaces || [];
                    setRemoveOpen(false);
                    setCatalog(rest);
                    setJob(null);
                    setResult(null);
                    setDirty(false);
                    setNotice(t('Workspace removed from the list (no local files were deleted).', 'Workspace removido da lista (nenhum arquivo local foi excluído).'));
                    if (rest[0]) void open(rest[0].id);
                    else { setId(''); setData(null); }
                }
                catch (e) {
                    if (mounted.current) setError(message(e.message));
                }
            }
            async function run(name) {
                setError(''); setNotice(''); setResult(null);
                try {
                    const value = await request({ operation: 'start', id, action: name, ...(name === 'deps' ? { audit: mode } : {}) });
                    if (mounted.current) setJob(value.job);
                }
                catch (e) {
                    if (mounted.current) setError(message(e.message));
                }
            }
            async function save() {
                setError('');
                try {
                    const paths = Object.fromEntries(Object.entries(settings.enginePaths).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));
                    const value = await request({ operation: 'settings', id, engines: settings.engines, enginePaths: paths, autoCheck, ...(settings.osvDatabaseDir?.trim() ? { osvDatabaseDir: settings.osvDatabaseDir.trim() } : {}) });
                    if (!mounted.current) return false;
                    setData(value);
                    setSettings(value.settings);
                    setAutoCheck(value.workspace.autoCheck);
                    setDirty(false);
                    setNotice(t('Settings saved.', 'Configurações salvas.'));
                    return true;
                }
                catch (e) {
                    if (mounted.current) setError(message(e.message));
                    return false;
                }
            }
            async function download(format) {
                setError('');
                try {
                    const value = await request({ operation: 'export', id, format });
                    const url = URL.createObjectURL(new Blob([value.text], { type: format === 'sarif' ? 'application/sarif+json' : 'text/markdown;charset=utf-8' })), a = document.createElement('a');
                    a.href = url;
                    a.download = value.filename;
                    document.body.append(a);
                    a.click();
                    a.remove();
                    setTimeout(() => URL.revokeObjectURL(url), 30000);
                    setNotice(t('Report download requested.', 'Download do relatório solicitado.'));
                }
                catch (e) {
                    setError(message(e.message));
                }
            }
            async function location(finding, copy) {
                setError('');
                try {
                    const value = await request({ operation: 'location', id, finding: finding.id });
                    if (copy) {
                        const copiedOk = await W.writeClipboardText(value.path + ':' + value.line);
                        if (!copiedOk) throw new Error(t('Clipboard access is unavailable. Copy the file location manually.', 'A área de transferência não está disponível. Copie a localização do arquivo manualmente.'));
                        setCopiedId(finding.id);
                        clearTimeout(copyTimer.current);
                        copyTimer.current = setTimeout(() => { if (mounted.current) setCopiedId(''); }, 1600);
                        setNotice(t('File location copied.', 'Localização do arquivo copiada.'));
                        return;
                    }
                    const navigation = securityHostContext?.get?.('uiWorkspace') || securityHostContext?.uiWorkspace;
                    const right = securityHostContext?.get?.('sidebarRight') || sidebar;
                    if (!right?.openResource || !value.sessionId || !navigation?.openSession)
                        throw new Error(t('Open the corresponding chat first, or copy the file location.', 'Abra a conversa correspondente primeiro ou copie a localização do arquivo.'));
                    const file = value.path.replace(/\\/g, '/').split('/').map(s => encodeURIComponent(s).replace(/%3A/ig, ':')).join('/');
                    navigation.openSession(value.sessionId);
                    await new Promise(resolve => requestAnimationFrame(resolve));
                    if (right.mounted?.getSnapshot?.() !== value.sessionId) throw new Error(t('Open the corresponding chat first, or copy the file location.', 'Abra a conversa correspondente primeiro ou copie a localização do arquivo.'));
                    right.openResource('dsh-resource://file/session/' + encodeURIComponent(value.sessionId) + '/' + file, { params: { line: value.line } });
                }
                catch (e) {
                    if (mounted.current) setError(message(e.message));
                }
            }
            const disabled = busy || loading || dirty;
            // Update protection: dsh-code-security
            __stardustUpdatesGuard(React, "dsh-code-security", { dirty, busy: busy || loading });
            const updateControls = typeof __stardustUpdatesFooter === 'function'
              ? __stardustUpdatesFooter(React, 'dsh-code-security') : null;

            const projectSwitcher = catalog.length ? h('div', { className: 'security-project-inline', 'data-tour': 'sec-project' },
                h(W.ChoiceMenu, {
                    id: controlId + '-project',
                    icon: 'folder',
                    label: t('Project', 'Projeto'),
                    value: id,
                    disabled: loading,
                    className: 'security-project-menu',
                    items: catalog.map(w => ({ id: w.id, label: w.label + ' — ' + w.root })),
                    onChange: next => {
                        if (dirty) setSwitchTo(next);
                        else void open(next);
                    },
                })) : null;

            const secTabsId = controlId + '-tabs';
            const auditModes = [
                { id: 'none', label: t('Dependency inventory (offline)', 'Apenas inventário de dependências (offline)') },
                { id: 'offline', label: t('Known vulnerabilities (local database)', 'Vulnerabilidades conhecidas (banco de dados local)') },
                { id: 'online', label: t('Known vulnerabilities (online)', 'Vulnerabilidades conhecidas (online)') },
            ];
            const securityTourSteps = [
                {
                    id: 'oled-radar',
                    selector: '[data-tour="sec-oled-radar"]',
                    fallback: '[data-tour="sec-scan"], [data-sec-empty-action="scan"], [data-copy-prompt]',
                    side: 'bottom',
                    title: t('Cockpit / List toggle & 24-LED OLED radar', 'Alternância Instrumento/Lista e radar OLED de 24 LEDs'),
                    desc: t(
                        'Default hardware cockpit: left OLED tracks posture, scope & active rule telemetry; right 24-dot LED matrix lights up by severity—click any lit dot to inspect it, or switch to List view anytime.',
                        'O padrão é o instrumento de hardware Braun/TE: o OLED à esquerda mostra a postura de segurança, o escopo e a telemetria das regras ativas; à direita, a matriz de 24 LEDs acende por severidade — clique em qualquer LED aceso para inspecioná-lo, ou volte à visão "Lista" quando quiser.',
                    ),
                    ...(!report?.hasScan
                        ? {
                              prompt: t(
                                  'Check this project for security issues with triggers, file locations, and redacted evidence',
                                  'Verifique os problemas de segurança deste projeto, com condições de gatilho, localizações de arquivo e evidências redigidas',
                              ),
                              promptLabel: t('Copy: Check this project', 'Copiar: Verificar este projeto'),
                          }
                        : {}),
                },
                {
                    id: 'keycaps',
                    selector: '[data-tour="sec-keycaps"]',
                    fallback: '[data-tour="sec-scan"], [data-tour="sec-project"]',
                    side: 'bottom',
                    title: t('Mechanical filter keys, ▶ Scan & Recheck', 'Teclas mecânicas de filtro, ▶ Verificar código e ciclo de reverificação'),
                    desc: t(
                        'Filter channels with 3D mechanical keys (All/Crit/High/Med/Low/New), trigger scans with vermilion ▶ Scan code, step through hits, and close the loop with Recheck fixes.',
                        'Filtre os canais com teclas mecânicas 3D (Todas/Crítica/Alta/Média/Baixa/Novas), dispare varreduras com ▶ Verificar código, avance pelos achados com ◀ Anterior / Próximo ▶ e feche o ciclo com Reverificar correções.',
                    ),
                },
                {
                    id: 'microscope',
                    selector: '[data-tour="sec-microscope"]',
                    fallback: '#' + secTabsId + '-tab-findings',
                    side: 'top',
                    title: t('Code Microscope evidence & fix actions', 'Evidências e ações de correção do microscópio de código'),
                    desc: t(
                        'Inspect file:line badges, fault-highlighted code slices, CWE remediation guidance, and 1-click Copy location, Open file, Copy fix prompt, or SARIF/Markdown exports.',
                        'Inspecione os selos arquivo:linha, os trechos de código com o defeito destacado, as orientações de correção por CWE e as ações de 1 clique Copiar localização, Abrir arquivo, Copiar instrução de correção ou exportar SARIF/Markdown.',
                    ),
                },
                {
                    id: 'dependencies',
                    selector: '#' + secTabsId + '-tab-dependencies',
                    fallback: '[data-tour="sec-scan"]',
                    side: 'bottom',
                    title: t('Dependency inventory & OSV audits', 'Inventário de dependências e auditorias OSV'),
                    desc: t(
                        'Inventory lockfile packages in Dependencies and audit against a local database or online OSV without uploading source code, or configure optional engines in Tools and settings.',
                        'Liste os pacotes dos lockfiles em Dependências e audite contra um banco de dados local ou o OSV online sem enviar o código-fonte, ou configure motores opcionais em Ferramentas e configurações.',
                    ),
                },
                {
                    id: 'theme-font',
                    selector: '.dsh-style-switcher',
                    fallback: '[data-dsh-header]',
                    side: 'bottom',
                    title: t('13 workbench styles & 8 font pairings', '13 estilos de workbench e 8 combinações de fonte'),
                    desc: t(
                        'Switch between 13 bright styles (auto-adapting to anodized dark slate in dark mode) and 8 font pairings synced across plugins.',
                        'Alterne entre 13 estilos claros (adaptados automaticamente a ardósia escura anodizada no modo escuro) e 8 combinações de fonte sincronizadas entre plugins.',
                    ),
                },
            ];

            return h(W.Page, {
                workbench,
                icon: 'shield',
                lang: portuguese() ? 'pt' : 'en',
                title: t('Code security', 'Segurança de código'),
                className: 'secw security-workbench',
                navigation: catalog.length ? h(W.Tabs, {
                    id: secTabsId,
                    label: t('Code security views', 'Vistas de segurança de código'),
                    value: activeTab,
                    onChange: setActiveTab,
                    items: [
                        { id: 'findings', label: t('Findings', 'Constatações'), count: report?.findings?.length },
                        { id: 'dependencies', label: t('Dependencies', 'Dependências') },
                        { id: 'settings', label: t('Tools and settings', 'Ferramentas e configurações') },
                    ],
                }) : null,
                tourSteps: securityTourSteps,
                tourStorageKey: 'dsh-code-security.tour.v1',
                modalOpen: Boolean(switchTo || removeOpen),
                onTourCopyPrompt: async text => {
                    const ok = await W.writeClipboardText(text);
                    if (ok) {
                        setNotice(t('Prompt copied — paste into chat.', 'Instrução copiada — cole na conversa para enviar.'));
                    }
                    return ok;
                },
                actions: catalog.length ? h(React.Fragment, null,
                    projectSwitcher,
                    h(W.Button, { className: 'security-scan-action', variant: 'primary', icon: 'shield', 'data-tour': 'sec-scan', disabled, onClick: () => run('scan') }, t('Scan code', 'Verificar código')),
                    h(W.Button, { className: 'security-scan-action', icon: 'search', disabled, onClick: () => run('diff') }, t('Check changes', 'Verificar alterações')),
                    h(W.Button, { className: 'security-scan-action', icon: 'check', 'data-tour': 'sec-verify', disabled: disabled || !report?.hasScan, onClick: () => run('verify') }, t('Recheck fixes', 'Reverificar correções')),
                    h(W.IconButton, { icon: 'refresh', spinning: busy || loading, label: t('Refresh results', 'Atualizar resultados'), disabled: busy || loading || dirty, onClick: () => open(id) }),
                    h(W.IconButton, { icon: 'trash', label: t('Remove workspace from list', 'Remover o workspace da lista'), disabled: busy || loading || !id, onClick: () => setRemoveOpen(true) })) : null,
            },
                h('style', { 'data-plugin-css': 'dsh-code-security/workbench' }, SECURITY_WORKBENCH_CSS),
                h(W.Status, { tone: 'error' }, error),
                h(W.Status, { tone: 'success' }, notice),
                loading && data && pendingId && pendingId !== id ? h(W.Status, null, t('Loading the selected project. The results below are still from the previous project until it finishes.', 'Carregando o projeto selecionado. Os resultados abaixo ainda são do projeto anterior até que termine.')) : null,
                busy ? h(W.Status, {
                    action: h(W.Button, { icon: 'close', onClick: () => request({ operation: 'cancel', id, job: job.id }).catch(e => setError(message(e.message))) }, t('Cancel check', 'Cancelar verificação')),
                },
                    h('span', null, t('Checking. You can close this panel and return for the result.', 'Verificando. Você pode fechar este painel e voltar depois para ver o resultado.')),
                    h('div', { className: 'dsh-progress secw-busy-progress', 'aria-hidden': 'true' },
                        h('div', { className: 'dsh-progress-bar', style: { '--dsh-progress-value': '65%' } }))) : null,
                result?.coverage && 'closedCount' in result && result.complete === false ? h('div', { className: 'secw-banner-wrap' }, h(Coverage, { rows: Array.isArray(result.coverage) ? result.coverage : [result.coverage] })) : null,
                result?.configurationError ? h(W.Status, { tone: 'error' }, message(result.configurationError)) : null,
                result && 'closedCount' in result ? h(W.Status, { tone: result.complete === false ? 'warn' : 'success' }, result.complete === false ? t('Recheck incomplete. No finding was marked fixed.', 'Reverificação incompleta. Nenhuma constatação foi marcada como corrigida.') : t('This recheck: closed ', 'Nesta reverificação: fechadas ') + result.closedCount + ' · ' + t('remaining ', 'ainda presentes ') + result.remainingCount + ' · ' + t('new ', 'novas ') + result.freshCount) : null,
                !catalog.length && loading ? h('div', { className: 'secw-skeleton-wrap' },
                    h(W.Skeleton, { variant: 'card', label: t('Loading projects…', 'Carregando projetos…') }),
                    h(W.Skeleton, { variant: 'row' }),
                    h(W.Skeleton, { variant: 'row' }),
                    h(W.Skeleton, { variant: 'row' }))
                : !catalog.length ? h(W.Empty, {
                    title: t('No checked projects yet', 'Nenhum projeto verificado ainda'),
                    icon: 'shield',
                    action: h('div', { className: 'secw-empty-stack' },
                        h('div', { className: 'dsh-wb-prompt-chips' },
                            h(SecurityPromptChip, {
                                variant: 'primary',
                                prompt: t(
                                    'Check this project for security issues with triggers, file locations, and redacted evidence',
                                    'Verifique os problemas de segurança deste projeto, com condições de gatilho, localizações de arquivo e evidências redigidas',
                                ),
                                label: t('Copy: Check this project', 'Copiar: Verificar este projeto'),
                            }),
                            h(SecurityPromptChip, {
                                prompt: t(
                                    'Review current Git changes for security issues with concrete triggers and code evidence',
                                    'Revise os problemas de segurança das alterações atuais do Git, relatando apenas resultados com condições de gatilho e evidências de código',
                                ),
                                label: t('Copy: Check Git diff', 'Copiar: Verificar as alterações do Git'),
                            }),
                            h(W.Button, { icon: 'refresh', onClick: () => {
                                setLoading(true);
                                request({ operation: 'list' }).then(v => {
                                    if (!mounted.current) return;
                                    setCatalog(v.workspaces);
                                    if (v.workspaces[0]) void open(v.workspaces[0].id);
                                    else setLoading(false);
                                }).catch(e => {
                                    if (mounted.current) { setError(message(e.message)); setLoading(false); }
                                });
                            } }, t('Refresh projects', 'Atualizar projetos')))),
                }, t('Copy a prompt below in one click and send it in a project chat — the project will appear here automatically.', 'Copie a instrução abaixo com um clique e envie na conversa do projeto — o projeto aparecerá aqui automaticamente.')) :
                h(W.TabPanel, { key: activeTab, id: secTabsId, activeTab },
                    activeTab === 'settings' ? h('section', { className: 'security-settings' },
                        h('div', null,
                            h('h3', null, t('Enhanced tools and automatic checks', 'Ferramentas avançadas e verificações automáticas')),
                            h('p', { className: 'secw-muted' }, t('Enhanced tools are optional. Built-in checks remain available; an incomplete selected engine is never counted as a pass.', 'As ferramentas avançadas são opcionais. As verificações embutidas continuam disponíveis; um motor selecionado que não terminou nunca é contado como aprovação.'))),
                        h('fieldset', { className: 'secw-fieldset', disabled: busy, 'data-dsh-card': '' },
                            h('legend', null, t('Code scanning engines', 'Motores de verificação de código')),
                            ['builtin', 'betterleaks', 'semgrep'].map(engine => h(W.Checkbox, {
                                key: engine,
                                label: names[engine],
                                checked: settings.engines.includes(engine),
                                disabled: busy,
                                onChange: checked => {
                                    setSettings(s => ({ ...s, engines: checked ? [...s.engines, engine] : s.engines.filter(x => x !== engine) }));
                                    setDirty(true);
                                },
                            }))),
                        ['betterleaks', 'semgrep', 'osv'].map(engine => h('div', { key: engine, className: 'secw-field-card', 'data-dsh-card': '' },
                            h('div', { className: 'secw-field-head' },
                                h('label', { htmlFor: controlId + '-path-' + engine }, names[engine] + t(' executable path (optional)', ' caminho do executável (opcional)')),
                                h(ExternalLink, { href: links[engine] }, t('Official installation', 'Instalação oficial'))),
                            h(W.Input, {
                                id: controlId + '-path-' + engine,
                                icon: 'file',
                                value: settings.enginePaths[engine] || '',
                                disabled: busy,
                                placeholder: t('Leave empty when available on PATH', 'Deixe vazio quando já estiver no PATH'),
                                onChange: e => {
                                    const value = e.target.value;
                                    setSettings(s => ({ ...s, enginePaths: { ...s.enginePaths, [engine]: value } }));
                                    setDirty(true);
                                },
                            }))),
                        h('div', { className: 'secw-field-card', 'data-dsh-card': '' },
                            h('div', { className: 'secw-field-head' },
                                h('label', { htmlFor: controlId + '-database' }, t('Offline database cache directory (optional)', 'Diretório de cache do banco de vulnerabilidades offline (opcional)')),
                                h(ExternalLink, { href: 'https://google.github.io/osv-scanner/usage/offline-mode/' }, t('Offline database guide', 'Guia do banco de dados offline'))),
                            h(W.Input, {
                                id: controlId + '-database',
                                icon: 'folder',
                                value: settings.osvDatabaseDir || '',
                                disabled: busy,
                                placeholder: t('Leave empty for the default OSV cache', 'Deixe vazio para usar o cache padrão do OSV'),
                                onChange: e => { setSettings(s => ({ ...s, osvDatabaseDir: e.target.value })); setDirty(true); },
                            }),
                            h('p', { className: 'secw-muted' }, t('OSV 2.7 uses cache/osv-scalibr/npm/all.zip. Download the database beforehand.', 'O OSV 2.7 usa cache/osv-scalibr/npm/all.zip. Baixe o banco de dados antes.'))),
                        h('div', { className: 'secw-field-card', 'data-dsh-card': '' },
                            h(W.Checkbox, {
                                label: t('Check changes after each turn', 'Verificar alterações ao final de cada turno'),
                                checked: autoCheck,
                                disabled: busy,
                                onChange: checked => { setAutoCheck(checked); setDirty(true); },
                            }),
                            h('p', { className: 'secw-muted' }, t('Automatic checks use built-in rules and include untracked Git files. Results are stored separately; new high-risk patterns are surfaced in later conversations.', 'As verificações automáticas usam apenas as regras embutidas e incluem arquivos novos não rastreados pelo Git. Os resultados são gravados separadamente; novos padrões de alto risco são destacados nas conversas seguintes.')),
                            data?.automatic ? h('p', { className: 'secw-muted' }, data.automatic.problem ? t('The last automatic check did not complete. Check changes manually and verify the Git workspace.', 'A última verificação automática não foi concluída. Verifique as alterações manualmente e confira o workspace do Git.') : t('Last automatic check: ', 'Última verificação automática: ') + new Date(data.automatic.time).toLocaleString(portuguese() ? 'pt-BR' : 'en-US') + ' · ' + t('High-risk patterns ', 'Padrões de alto risco ') + data.automatic.highRisk) : null),
                        h('div', { className: 'secw-tools' },
                            h(W.Button, { variant: 'primary', icon: 'check', disabled: busy || !dirty, onClick: save }, t('Save settings', 'Salvar configurações')),
                            h(W.Button, { icon: 'close', disabled: busy || !dirty, onClick: () => { setSettings(data.settings); setAutoCheck(data.workspace.autoCheck); setDirty(false); } }, t('Cancel edits', 'Cancelar alterações')),
                            h(W.Button, { icon: 'shield', disabled, onClick: () => run('health') }, t('Check tools', 'Verificar ferramentas'))),
                        dirty ? h('p', { className: 'secw-muted' }, t('Save your settings before starting a check.', 'Salve as configurações antes de iniciar uma verificação.')) : null,
                        busy && !result?.checks && !result?.engines ? h(W.Skeleton, { variant: 'card', label: t('Checking tools…', 'Verificando ferramentas…') }) : null,
                        result?.engines ? h(Coverage, { rows: result.engines }) : null,
                        result?.checks ? h(HealthReport, { result }) : null,
                        result?.database ? h('div', { className: 'secw-field-card', 'data-dsh-card': '' },
                            h('p', { className: 'secw-file' }, result.database.directory),
                            result.database.available ? result.database.databases.map(db => h('p', { key: db.ecosystem, className: 'secw-muted' }, db.ecosystem + ' · ' + t('Cache file modified: ', 'Arquivo de cache modificado em: ') + new Date(db.fileModifiedAt).toLocaleString(portuguese() ? 'pt-BR' : 'en-US'))) : h('p', { className: 'secw-muted' }, t('No offline database was found.', 'Nenhum banco de vulnerabilidades offline foi encontrado.')),
                            h('p', { className: 'secw-muted' }, t('A file timestamp does not establish the freshness of every advisory.', 'A data do arquivo não estabelece a atualidade de cada aviso de vulnerabilidade.'))) : null)
                    : activeTab === 'dependencies' ? h('section', { className: 'security-settings' },
                        h('div', null,
                            h('h3', null, t('Dependencies and known vulnerabilities', 'Dependências e vulnerabilidades conhecidas')),
                            h('p', { className: 'secw-muted' }, mode === 'online' ? t('Online auditing queries OSV with package names, versions and dependency metadata; source code is not uploaded.', 'A auditoria online consulta o OSV com nomes de pacotes, versões e metadados de dependências; o código-fonte não é enviado.') : t('An inventory is not a vulnerability audit. Offline auditing requires a previously downloaded database.', 'O inventário não é uma auditoria de vulnerabilidades. A auditoria offline exige um banco de dados baixado antes.'))),
                        h('div', { className: 'secw-field-card', 'data-dsh-card': '' },
                            h('span', { className: 'secw-label', id: controlId + '-audit-label' }, t('Check mode', 'Modo de verificação')),
                            h(W.ChoiceMenu, {
                                id: controlId + '-audit',
                                icon: 'filter',
                                label: t('Check mode', 'Modo de verificação'),
                                value: mode,
                                disabled: busy,
                                items: auditModes,
                                onChange: setMode,
                            }),
                            h('div', { className: 'secw-tools' },
                                h(W.Button, { variant: 'primary', icon: 'search', disabled, onClick: () => run('deps') }, t('Check dependencies', 'Verificar dependências')))),
                        busy && !result?.dependencies ? h(W.Skeleton, { variant: 'card', label: t('Checking dependencies…', 'Verificando dependências…') }) : null,
                        result?.dependencies ? h('div', { className: 'secw-vuln-list' },
                            h('p', null, t('Dependencies: ', 'Dependências encontradas: ') + (result.dependenciesTotal ?? result.dependencies.length)),
                            ...(result.warnings || []).map((warning, i) => h(W.Status, { key: i, tone: 'warn', className: 'secw-inline-status' }, message(warning))),
                            result.audit ? h(React.Fragment, null,
                                h(Coverage, { rows: [result.audit.coverage] }),
                                h('p', null, t('Known vulnerabilities: ', 'Vulnerabilidades conhecidas: ') + (result.audit.vulnerabilitiesTotal ?? result.audit.vulnerabilities.length)),
                                result.audit.vulnerabilities.map((v, i) => h('article', { key: v.id + v.package + i, className: 'secw-finding', 'data-dsh-card': '' },
                                    h('strong', null, v.package + '@' + v.version),
                                    h('p', null, v.summary),
                                    h('p', { className: 'secw-muted' }, t('Fixed versions: ', 'Versões corrigidas: ') + (v.fixedVersions?.join(', ') || t('Not available', 'Indisponível'))),
                                    h(ExternalLink, { href: v.url }, v.id)))) : null) : null)
                    : h(SecurityResults, { report, findings, fresh, filter, setFilter, limit, setLimit, viewMode: resultsViewMode, setViewMode: setResultsViewMode, busy, loading, disabled, onRun: run, download, copiedId, onOpen: f => location(f, false), onCopy: f => location(f, true) })),
                updateControls,
                switchTo ? h(W.Dialog, {
                    title: t('Unsaved settings', 'Configurações não salvas'),
                    tone: 'warn',
                    closeLabel: t('Keep editing', 'Continuar editando'),
                    onClose: () => setSwitchTo(''),
                    footer: h(React.Fragment, null,
                        h(W.Button, { onClick: () => setSwitchTo('') }, t('Keep editing', 'Continuar editando')),
                        h(W.Button, { variant: 'danger', icon: 'trash', onClick: () => { const next = switchTo; setSwitchTo(''); void open(next); } }, t('Discard and switch', 'Descartar e trocar')),
                        h(W.Button, { variant: 'primary', icon: 'check', onClick: async () => { if (await save()) { const next = switchTo; setSwitchTo(''); void open(next); } } }, t('Save and switch', 'Salvar e trocar'))),
                }, h('p', null, t('Choose what to do with the current settings before switching projects.', 'Antes de trocar de projeto, escolha o que fazer com as alterações atuais.'))) : null,
                removeOpen && id ? h(W.Dialog, {
                    title: t('Remove workspace from list', 'Remover o workspace da lista'),
                    tone: 'warn',
                    closeLabel: t('Cancel', 'Cancelar'),
                    onClose: () => setRemoveOpen(false),
                    footer: h(React.Fragment, null,
                        h(W.Button, { onClick: () => setRemoveOpen(false) }, t('Cancel', 'Cancelar')),
                        h(W.Button, { variant: 'danger', icon: 'trash', disabled: busy, onClick: removeCurrentWorkspace }, t('Confirm remove', 'Confirmar remoção'))),
                },
                    h('p', null, t('Removes this workspace from the Code Security list and turns off automatic checks for it. No files on disk are deleted; scan the workspace again in chat to re-register it.', 'Remove este workspace da lista de Segurança de Código e desliga as verificações automáticas dele. Nenhum arquivo em disco é excluído; varra o workspace novamente na conversa para registrá-lo de novo.')),
                    data?.workspace?.root ? h('p', { className: 'secw-file' }, data.workspace.root) : null) : null);
        }
        function apply(ctx) {
            securityHostContext = ctx;
            W.register(ctx, { id: 'dsh-code-security.workbench', label: () => t('Code security', 'Segurança de código'), icon: 'shield', component: Workbench, order: 59 });
            try { locale = ctx.get?.('locale') || ctx.locale; } catch { locale = ctx.locale; }
            try { sidebar = ctx.get?.('sidebarRight') || ctx.sidebarRight; } catch { }
            ctx.slots.inject('settings.section', () => ctx.slots.register({ name: 'settings.section', id: 'dsh-code-security', order: 59, label: () => t('Code security', 'Segurança de código'), inject: () => ({}) }, Workbench));
        }
        return { inject: ['slots', 'locale'], apply };
    } });

'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  PROVIDER_INFO,
  PROVIDER_MODELS,
  llmProviderToKeyProvider,
  testLlmConnection,
  updateApiKeys,
  updateLlmConfig,
  type ApiKeyProvider,
  type LLMProvider,
} from '@/lib/api/config';
import { fetchGitHubAuthUrl, githubCallback } from '@/lib/api/mcp';
import { useStatusCache } from '@/lib/context/status-cache';
import { useTranslations } from '@/lib/i18n';
import { markOnboardingDone, onboardingDestination } from '@/lib/onboarding';

type Step = 'llm' | 'github';

const LOCAL_DEFAULT_BASE: Partial<Record<LLMProvider, string>> = {
  ollama: 'http://localhost:11434',
  openai_compatible: 'http://localhost:8080/v1',
};

export function OnboardingFlow() {
  const { t } = useTranslations();
  const router = useRouter();
  const { status, refreshStatus } = useStatusCache();

  const [step, setStep] = useState<Step>('llm');
  const [llmConfigured, setLlmConfigured] = useState(false);

  const [provider, setProvider] = useState<LLMProvider>('openai');
  const [model, setModel] = useState(PROVIDER_INFO.openai.defaultModel);
  const [apiKey, setApiKey] = useState('');
  const [apiBase, setApiBase] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showToken, setShowToken] = useState(false);
  const [token, setToken] = useState('');
  const [githubUser, setGithubUser] = useState<string | null>(null);

  const info = PROVIDER_INFO[provider];
  const needsBase = Boolean(info.requiresBaseUrl) || provider in LOCAL_DEFAULT_BASE;

  const onProviderChange = (next: LLMProvider) => {
    setProvider(next);
    setModel(PROVIDER_INFO[next].defaultModel);
    setApiKey('');
    setApiBase(LOCAL_DEFAULT_BASE[next] ?? '');
    setError(null);
  };

  const finish = () => {
    markOnboardingDone();
    router.replace(onboardingDestination(llmConfigured));
  };

  const saveLlm = async () => {
    setError(null);
    if (info.requiresKey && !apiKey.trim()) {
      setError(t('onboarding.llm.keyRequired'));
      return;
    }
    if (info.requiresBaseUrl && !apiBase.trim()) {
      setError(t('onboarding.llm.baseRequired'));
      return;
    }
    setBusy(true);
    try {
      if (apiKey.trim()) {
        await updateApiKeys({ [llmProviderToKeyProvider(provider)]: apiKey.trim() } as Record<
          ApiKeyProvider,
          string
        >);
      }
      await updateLlmConfig({
        provider,
        model: model.trim(),
        api_base: apiBase.trim() || null,
      });
      const health = await testLlmConnection();
      if (!health.healthy) {
        setError(health.error || t('onboarding.llm.testFailed'));
        return;
      }
      await refreshStatus();
      setLlmConfigured(true);
      setStep('github');
    } catch (e) {
      setError(e instanceof Error ? e.message : t('onboarding.llm.testFailed'));
    } finally {
      setBusy(false);
    }
  };

  const skipLlm = () => {
    setLlmConfigured(Boolean(status?.llm_configured));
    setStep('github');
  };

  const connectGitHub = async () => {
    setError(null);
    setBusy(true);
    try {
      const { url, error: authError } = await fetchGitHubAuthUrl();
      if (url) {
        // Finish first so the user is not bounced back into onboarding.
        markOnboardingDone();
        window.location.href = url;
        return;
      }
      setError(authError || t('onboarding.github.unavailable'));
      setShowToken(true);
    } catch {
      setError(t('onboarding.github.unavailable'));
      setShowToken(true);
    } finally {
      setBusy(false);
    }
  };

  const connectWithToken = async () => {
    if (!token.trim()) return;
    setError(null);
    setBusy(true);
    try {
      const result = await githubCallback(undefined, token.trim());
      if (!result.authenticated) {
        setError(result.message || t('onboarding.github.tokenFailed'));
        return;
      }
      setToken('');
      setGithubUser(result.user ?? '');
    } catch (e) {
      setError(e instanceof Error ? e.message : t('onboarding.github.tokenFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-6 py-12">
      <nav aria-label={t('onboarding.step', { current: step === 'llm' ? 1 : 2, total: 2 })}>
        <ol className="flex items-center gap-3">
          {(['llm', 'github'] as const).map((s, i) => {
            const active = s === step;
            const done = step === 'github' && s === 'llm';
            return (
              <li
                key={s}
                aria-current={active ? 'step' : undefined}
                className="flex flex-1 items-center gap-2"
              >
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    active || done ? 'bg-primary text-white' : 'bg-secondary text-ink-soft'
                  }`}
                >
                  {done ? '✓' : i + 1}
                </span>
                <span
                  className={`text-xs font-bold uppercase tracking-wide ${
                    active ? 'text-ink' : 'text-ink-soft'
                  }`}
                >
                  {t(s === 'llm' ? 'onboarding.stepLlm' : 'onboarding.stepGithub')}
                </span>
                {i === 0 && <span className="h-px flex-1 bg-[#e6e3dc]" />}
              </li>
            );
          })}
        </ol>
      </nav>

      {step === 'llm' ? (
        <section className="mt-3">
          <h1 className="text-3xl font-bold text-ink">{t('onboarding.llm.title')}</h1>
          <p className="mt-2 text-sm text-ink-soft">{t('onboarding.llm.description')}</p>

          <div className="mt-6 space-y-4">
            <div>
              <Label htmlFor="ob-provider">{t('onboarding.llm.provider')}</Label>
              <select
                id="ob-provider"
                value={provider}
                onChange={(e) => onProviderChange(e.target.value as LLMProvider)}
                className="mt-1 h-10 w-full rounded-lg border border-[#c9c5bc] bg-white px-3 text-sm"
              >
                {(Object.keys(PROVIDER_INFO) as LLMProvider[]).map((p) => (
                  <option key={p} value={p}>
                    {PROVIDER_INFO[p].name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <Label htmlFor="ob-model">{t('onboarding.llm.model')}</Label>
              <Input
                id="ob-model"
                list="ob-models"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="mt-1"
              />
              <datalist id="ob-models">
                {PROVIDER_MODELS[provider].map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            </div>

            {needsBase && (
              <div>
                <Label htmlFor="ob-base">{t('onboarding.llm.baseUrl')}</Label>
                <Input
                  id="ob-base"
                  value={apiBase}
                  placeholder={info.baseUrlPlaceholder}
                  onChange={(e) => setApiBase(e.target.value)}
                  className="mt-1"
                />
              </div>
            )}

            <div>
              <Label htmlFor="ob-key">
                {t('onboarding.llm.apiKey')}
                {!info.requiresKey && ` (${t('common.optional')})`}
              </Label>
              <Input
                id="ob-key"
                type="password"
                autoComplete="off"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                className="mt-1"
              />
            </div>
          </div>

          {error && (
            <p role="alert" className="mt-4 text-sm text-red-700">
              {error}
            </p>
          )}

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Button onClick={saveLlm} disabled={busy}>
              {busy ? t('onboarding.llm.testing') : t('onboarding.llm.saveContinue')}
            </Button>
            <Button variant="outline" onClick={skipLlm} disabled={busy}>
              {t('onboarding.llm.skip')}
            </Button>
          </div>
          <p className="mt-3 text-xs text-ink-soft">{t('onboarding.llm.skipHint')}</p>
        </section>
      ) : (
        <section className="mt-3">
          <h1 className="text-3xl font-bold text-ink">{t('onboarding.github.title')}</h1>
          <p className="mt-2 text-sm text-ink-soft">{t('onboarding.github.description')}</p>

          {error && (
            <p role="alert" className="mt-4 text-sm text-red-700">
              {error}
            </p>
          )}

          {githubUser !== null && (
            <p role="status" className="mt-4 text-sm font-semibold text-green-700">
              {t('onboarding.github.connected', { user: githubUser })}
            </p>
          )}

          {showToken && githubUser === null && (
            <div className="mt-4">
              <Label htmlFor="ob-gh-token">{t('onboarding.github.tokenLabel')}</Label>
              <div className="mt-1 flex gap-2">
                <Input
                  id="ob-gh-token"
                  type="password"
                  autoComplete="off"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                />
                <Button onClick={connectWithToken} disabled={busy || !token.trim()}>
                  {t('onboarding.github.tokenConnect')}
                </Button>
              </div>
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center gap-3">
            {githubUser === null && (
              <Button onClick={connectGitHub} disabled={busy}>
                {t('onboarding.github.connect')}
              </Button>
            )}
            <Button
              variant={githubUser === null ? 'outline' : 'default'}
              onClick={finish}
              disabled={busy}
            >
              {llmConfigured
                ? t('onboarding.github.skipToUpload')
                : t('onboarding.github.skipToProfile')}
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}

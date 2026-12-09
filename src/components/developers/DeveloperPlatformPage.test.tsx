// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DeveloperPlatformPage, developerExample } from './DeveloperPlatformPage';

vi.mock('#/lib/i18n', () => ({ useI18n: () => ({ locale: 'en' }) }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('links to real gateway developer resources', () => {
  render(<DeveloperPlatformPage />);
  expect(screen.getAllByRole('link', { name: 'Get an API key' })[0].getAttribute('href')).toBe('/dashboard?locale=en#api-keys');
  expect(screen.getByRole('link', { name: 'Model routing' }).getAttribute('href')).toBe('/docs?locale=en#routing');
  expect(screen.getByRole('link', { name: 'Client SDKs' }).getAttribute('href')).toBe('/sdk?locale=en');
});

it('keeps install language independent and copies the currently selected example', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  render(<DeveloperPlatformPage />);
  fireEvent.click(within(screen.getByRole('group', { name: 'Install language' })).getByRole('button', { name: 'Python' }));
  expect(screen.getByText('pip install openai')).toBeTruthy();
  expect(screen.getByRole('tab', { name: 'TYPESCRIPT' }).getAttribute('aria-selected')).toBe('true');
  fireEvent.click(screen.getByRole('tab', { name: 'PYTHON' }));
  fireEvent.click(screen.getByRole('button', { name: 'Stream tokens' }));
  const panel = screen.getByRole('tabpanel');
  expect(panel.textContent).toContain('stream=True');
  expect(panel.textContent).toContain('for chunk in response');
  fireEvent.click(screen.getAllByRole('button', { name: 'Copy code' }).at(-1)!);
  await waitFor(() => expect(writeText).toHaveBeenCalledWith(panel.textContent));
  expect(screen.getByText('Copied')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Call a tool' }));
  expect(screen.getByRole('tabpanel').textContent).toContain('get_weather');
  expect(screen.queryByText('Copied')).toBeNull();
});

it('shows an actionable copy failure and produces compatible snippets in both languages', async () => {
  vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('Denied')) } });
  render(<DeveloperPlatformPage />);
  fireEvent.click(screen.getAllByRole('button', { name: 'Copy code' }).at(-1)!);
  await screen.findByText('Select code to copy');
  for (const language of ['typescript', 'python'] as const) {
    for (const mode of ['request', 'stream', 'tools'] as const) {
      const code = developerExample(language, mode, 'https://gateway.example/v1');
      expect(code).toContain('https://gateway.example/v1');
      expect(code).toContain('WHEELROUTER_API_KEY');
      expect(code).not.toContain('openrouter.ai');
    }
  }
});

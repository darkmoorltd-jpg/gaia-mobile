import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const root = process.cwd();
const routePath = 'app/(tabs)/voice.tsx';
const voiceScreenPath = 'src/screens/VoiceAgronomistScreen.tsx';
const route = readFileSync(path.join(root, routePath), 'utf8');
const voiceScreen = readFileSync(path.join(root, voiceScreenPath), 'utf8');
const assistant = readFileSync(path.join(root, 'src/screens/UnifiedAssistantScreen.tsx'), 'utf8');
const tabs = readFileSync(path.join(root, 'app/(tabs)/_layout.tsx'), 'utf8');
const rootLayout = readFileSync(path.join(root, 'app/_layout.tsx'), 'utf8');
const nativeBridge = readFileSync(path.join(root, 'modules/gaia-audio-engine/src/GaiaAudioEngine.ts'), 'utf8');

function resolvesLocalImport(fromFile, specifier) {
  let base;
  if (specifier.startsWith('src/')) base = path.join(root, specifier);
  else if (specifier.startsWith('@/')) base = path.join(root, 'src', specifier.slice(2));
  else if (specifier.startsWith('.')) base = path.resolve(root, path.dirname(fromFile), specifier);
  else return true;
  return [
    base, base + '.ts', base + '.tsx', base + '.js', base + '.jsx',
    base + '.json', path.join(base, 'index.ts'), path.join(base, 'index.tsx'),
    path.join(base, 'index.js'),
  ].some(candidate => existsSync(candidate));
}

test('Voice Agronomist route and every direct local import resolve', () => {
  assert.ok(existsSync(path.join(root, routePath)));
  const imports = [...route.matchAll(/(?:import|export)\s+(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g)]
    .map(match => match[1]);
  const unresolved = imports.filter(specifier => !resolvesLocalImport(routePath, specifier));
  assert.deepEqual(unresolved, [], 'Unresolved Voice screen imports: ' + unresolved.join(', '));
});

test('Unified assistant navigation preserves access to the voice specialist route', () => {
  assert.match(assistant, /Voice assistant/);
  assert.match(assistant, /Voice assistant/);
  assert.match(assistant, /\/\(tabs\)\/voice/);
  assert.match(assistant, /openSpecialist\(route as any\)/);
  assert.match(tabs, /<Tabs\.Screen[\s\S]*?name="voice"/);
  assert.match(rootLayout, /<Stack\.Screen name="\(tabs\)"/);
});

test('Missing custom native audio module cannot throw during module import', () => {
  assert.match(nativeBridge, /try\s*\{[\s\S]*?requireNativeModule<NativeGaiaAudioEngine>\(['"]GaiaAudioEngine['"]\)/);
  assert.match(nativeBridge, /Native audio module unavailable/);
  assert.match(nativeBridge, /new Proxy/);
  assert.match(nativeBridge, /addListener: \(\) => \(/);
  assert.match(nativeBridge, /export function getGaiaAudioEngineAvailability/);
});

test('Voice screen has an error boundary with a visible retry action', () => {
  assert.ok(voiceScreen.includes('class VoiceErrorBoundary extends React.Component'));
  assert.ok(voiceScreen.includes('TRY AGAIN'));
  assert.ok(voiceScreen.includes('this.state.error.message'));
});

test('Voice route uses a static native import and cannot remain on a dynamic-import spinner', () => {
  assert.ok(existsSync(path.join(root, voiceScreenPath)));
  assert.ok(route.includes("import VoiceAgronomistScreen from '../../src/screens/VoiceAgronomistScreen'"));
  assert.ok(route.includes('<VoiceRouteBoundary>') && route.includes('<VoiceAgronomistScreen />') && route.includes('</VoiceRouteBoundary>'));
  assert.ok(!/\bimport\s*\(\s*['\"]/.test(route), 'Route must not use a dynamic module import');
  assert.ok(voiceScreen.includes('export default VoiceWrapped'));
});

test('Optional ONNX VAD loads after Voice mounts and cannot block screen startup', () => {
  assert.match(voiceScreen, /import type \{ StreamingOnnxVad \} from ['"]src\/utils\/streamingOnnxVad['"]/);
  assert.match(voiceScreen, /await import\(['"]src\/utils\/streamingOnnxVad['"]\)/);
  assert.match(voiceScreen, /model unavailable; adaptive VAD fallback active/);
  assert.doesNotMatch(voiceScreen, /^import \{ StreamingOnnxVad \} from ['"]src\/utils\/streamingOnnxVad['"]/m);
});

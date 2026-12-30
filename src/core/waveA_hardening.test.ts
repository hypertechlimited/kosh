import assert from 'node:assert/strict';
import test from 'node:test';
import { addPaisa, assertSafePaisa, subPaisa, toPaisa } from './money';
import { sanitizePrintHtmlFragment } from './printEngine';
import {
  err,
  exhaustiveNever,
  flatMapResult,
  isErr,
  isOk,
  mapResult,
  ok,
  unwrapOr,
  type Result,
} from './result';
import { loadPinLockConfig, pinStorageKey } from './security';

test('sanitizePrintHtmlFragment neutralizes adversarial XSS, SVG, MathML, comment, and CSS payloads', () => {
  const vectors = [
    '<script>alert(1)</script><p>Invoice</p>',
    '<img src="x" onerror="alert(1)" />',
    '<svg><use href="javascript:alert(1)" /><animate onbegin="alert(1)" /></svg>',
    '<math><maction actiontype="statusline#http://evil">click</maction></math>',
    '<a href="&#x6a;avascript:alert(1)">link</a>',
    '<a href="java\tscript:alert(1)">tablink</a>',
    '<img srcset="javascript:alert(1) 1x" />',
    '<div background="vbscript:msgbox(1)">bg</div>',
    '<div style="width:expression(alert(1))">css</div>',
    '<style>body{background:url(javascript:alert(1))}</style>',
    '<div style="background:url(data:text/html,<script>alert(1)</script>)">inline</div>',
    '<div style="@import url(https://evil.example/a.css)">imp</div>',
    '<scr<script>ipt>alert(1)</scr</script>ipt>',
    '<!-- <script>alert(1)</script> --><span>OK</span>',
    '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
  ];

  for (const payload of vectors) {
    const clean = sanitizePrintHtmlFragment(payload);
    assert.equal(/<\s*script\b/i.test(clean), false, `script leaked from: ${payload}`);
    assert.equal(/<\s*iframe\b/i.test(clean), false, `iframe leaked from: ${payload}`);
    assert.equal(/<\s*math\b/i.test(clean), false, `math leaked from: ${payload}`);
    assert.equal(/<\s*style\b/i.test(clean), false, `style leaked from: ${payload}`);
    assert.equal(/<\s*use\b/i.test(clean), false, `svg use leaked from: ${payload}`);
    assert.equal(/\son[a-z]+\s*=/i.test(clean), false, `event handler leaked from: ${payload}`);
    assert.equal(/javascript:|vbscript:|expression\(|@import/i.test(clean), false, `dangerous scheme/css leaked from: ${payload}`);
    assert.equal(clean.includes('<!--'), false, `html comment leaked from: ${payload}`);
  }

  // Preserves legitimate invoice text & Devanagari markup
  const legitimate = '<div class="font-mono"><h3>कर बीजक #001</h3><p>NPR 1,500.00</p></div>';
  const kept = sanitizePrintHtmlFragment(legitimate);
  assert.ok(kept.includes('कर बीजक #001'));
  assert.ok(kept.includes('NPR 1,500.00'));
});

test('pinStorageKey confines workspace identifiers and loadPinLockConfig rejects tampered payloads', () => {
  assert.equal(pinStorageKey('default'), 'kosh_pin_lock_v1');
  assert.equal(pinStorageKey('shop-01/../../evil'), 'kosh_pin_lock_v1::shop-01evil');
  assert.equal(pinStorageKey('  ws_alpha  '), 'kosh_pin_lock_v1::ws_alpha');

  const store = new Map<string, string>();
  const origWindow = globalThis.window;
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      },
    },
  });

  try {
    // Reject missing salt/hash
    store.set('kosh_pin_lock_v1', JSON.stringify({ enabled: true, salt: '', hash: 'abc' }));
    assert.equal(loadPinLockConfig('default'), null);

    // Clamp negative/NaN lockout counters and strip invalid/weak staffUsers entries
    store.set(
      'kosh_pin_lock_v1',
      JSON.stringify({
        enabled: true,
        salt: 'valid-salt',
        hash: 'valid-hash',
        iterations: 1,
        autoLockMinutes: -5,
        failedAttempts: -999,
        lockedUntilMs: 'not-a-number',
        staffUsers: [
          { id: 'u1', name: 'Valid Cashier', role: 'CASHIER', salt: 's1', hash: 'h1', iterations: 120_000 },
          { id: 'u2', name: 'Fake Role', role: 'SUPER_ADMIN_ROOT', salt: 's2', hash: 'h2', iterations: 120_000 },
          { id: 'u3', name: 'Empty Hash', role: 'OWNER', salt: 's3', hash: '', iterations: 120_000 },
          { id: 'u4', name: 'Weak Iter', role: 'ACCOUNTANT', salt: 's4', hash: 'h4', iterations: 5 },
        ],
      })
    );
    const loaded = loadPinLockConfig('default');
    assert.ok(loaded);
    assert.equal(loaded.iterations, 120_000);
    assert.equal(loaded.autoLockMinutes, 1);
    assert.equal(loaded.failedAttempts, 0);
    assert.equal(loaded.lockedUntilMs, 0);
    assert.equal(loaded.staffUsers?.length, 1);
    assert.equal(loaded.staffUsers?.[0]?.id, 'u1');
    assert.equal(loaded.staffUsers?.[0]?.role, 'CASHIER');
  } finally {
    Object.defineProperty(globalThis, 'window', { configurable: true, value: origWindow });
  }
});

test('Rust-grade Result algebra and checked PaisaBranded integer arithmetic enforce invariants', () => {
  const parse = (n: number): Result<number> =>
    Number.isFinite(n) && n >= 0 ? ok(n) : err({ code: 'INVALID_NUM', message: 'Must be non-negative finite' });

  const good = flatMapResult(mapResult(parse(10), (x) => x * 2), (x) => ok(x + 5));
  assert.equal(isOk(good), true);
  assert.equal(unwrapOr(good, 0), 25);

  const bad = mapResult(parse(-3), (x) => x * 2);
  assert.equal(isErr(bad), true);
  assert.equal(unwrapOr(bad, 99), 99);
  assert.throws(() => exhaustiveNever('UNEXPECTED' as never, 'Test'), /Test: UNEXPECTED/);

  const p1 = assertSafePaisa(toPaisa(100.1));
  const p2 = assertSafePaisa(toPaisa(0.2));
  assert.equal(addPaisa(p1, p2), 10030);
  assert.equal(subPaisa(p1, p2), 9990);
  assert.throws(() => assertSafePaisa(12.5), /safe integer paisa/);
  assert.throws(() => assertSafePaisa(Number.MAX_SAFE_INTEGER + 1), /safe integer paisa/);
});

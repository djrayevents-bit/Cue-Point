import { useState } from 'react';
import { supabase } from '../supabase';
import { BRAND_ACCENT, BRAND_FONT, BRAND_GRADIENT, BRAND_INK, BRAND_RADIUS, GLASS_SURFACE } from '../brand';
import {
  formatPhoneInput,
  isValidEmail,
  mapOtpError,
  maskDestination,
  normalizePhoneE164,
  requestAuthOtp,
  verifyEmailOtpOnClient,
} from '../authOtp';
import { PUBLIC_SIGNUP_ENABLED } from '../privateOs';
import { PrivacyTermsNotice, PUBLIC_MUTED } from './PublicLegal';

const AUTH_CARD = {
  width: '100%', maxWidth: 420, ...GLASS_SURFACE, borderRadius: 24,
  padding: '32px 32px 32px',
  boxSizing: 'border-box',
  color: '#F4F5F8',
};
const AUTH_INPUT = {
  width: '100%', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: BRAND_RADIUS.field,
  padding: '12px 16px', color: '#F4F5F8', fontSize: 16, fontFamily: BRAND_FONT,
  outline: 'none', boxSizing: 'border-box', minHeight: 44,
};
const AUTH_LABEL = {
  fontSize: 14, color: '#C5C7D1', fontWeight: 700, marginBottom: 8, display: 'block',
  textTransform: 'uppercase', letterSpacing: '0.12em', fontFamily: BRAND_FONT,
};
const AUTH_CTA = {
  width: '100%', padding: '16px 24px', border: 'none', borderRadius: 16, minHeight: 48,
  background: BRAND_GRADIENT, color: '#fff', fontSize: 16, fontWeight: 800,
  cursor: 'pointer', fontFamily: BRAND_FONT, boxShadow: '0 8px 24px rgba(108,77,246,0.35)',
};

const ChannelToggle = ({ channel, onChange }) => (
  <div style={{
    display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 18,
    background: 'rgba(255,255,255,0.06)', borderRadius: 16, padding: 8,
  }}>
    {[
      { id: 'email', label: 'Email code' },
      { id: 'sms', label: 'Text message' },
    ].map((opt) => (
      <button
        key={opt.id}
        type="button"
        onClick={() => onChange(opt.id)}
        style={{
          border: 'none', borderRadius: 12, padding: '12px 10px', minHeight: 44,
          fontFamily: BRAND_FONT, fontWeight: 800, fontSize: 14, cursor: 'pointer',
          background: channel === opt.id ? 'rgba(255,255,255,0.12)' : 'transparent',
          color: channel === opt.id ? '#fff' : '#C5C7D1',
          boxShadow: channel === opt.id ? 'inset 0 1px 0 rgba(255, 168, 92, 0.28)' : 'none',
        }}
      >
        {opt.label}
      </button>
    ))}
  </div>
);

const focusBorder = {
  onFocus: (e) => { e.target.style.borderColor = BRAND_ACCENT; },
  onBlur: (e) => { e.target.style.borderColor = 'rgba(255,255,255,0.12)'; },
};

const PhoneField = ({ value, onChange, label = 'Mobile number', onEnter, id = 'auth-phone' }) => (
  <div style={{ marginBottom: 18 }}>
    <label htmlFor={id} style={AUTH_LABEL}>{label}</label>
    <input
      id={id}
      value={value}
      onChange={(e) => onChange(formatPhoneInput(e.target.value))}
      placeholder="(555) 000-0000"
      type="tel"
      inputMode="tel"
      autoComplete="tel"
      onKeyDown={(e) => e.key === 'Enter' && onEnter && onEnter()}
      style={AUTH_INPUT}
      {...focusBorder}
    />
    <div style={{ fontSize: 14, color: '#C5C7D1', marginTop: 8 }}>
      US numbers work as 10 digits — we’ll send a text to +1…
    </div>
  </div>
);

async function startCheckout({ accessToken, name, email }) {
  const res = await fetch('/api/stripe', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ action: 'checkout', name, ...(email ? { email } : {}) }),
  });
  const data = await res.json().catch(() => ({}));
  if (data.url) {
    window.location.href = data.url;
    return true;
  }
  return false;
}

/**
 * Passwordless login — Email OTP or SMS OTP.
 */
export function LoginPage({ AuthShell, goToSignup }) {
  const [channel, setChannel] = useState('sms'); // prefer text login
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState('identify'); // identify | code
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(false);
  const [sentTo, setSentTo] = useState('');
  const [verifyEmail, setVerifyEmail] = useState('');

  const destination = channel === 'email' ? email.trim() : phone.trim();

  const sendCode = async () => {
    setError('');
    setInfo('');
    if (channel === 'email') {
      if (!isValidEmail(email)) { setError('Enter a valid email address.'); return; }
    } else if (!normalizePhoneE164(phone)) {
      setError('Enter a valid mobile number, like (555) 123-4567.');
      return;
    }
    setLoading(true);
    try {
      const e164 = channel === 'sms' ? normalizePhoneE164(phone) : null;
      const data = await requestAuthOtp({
        action: 'send',
        channel,
        ...(channel === 'email' ? { email: email.trim() } : { phone: e164 }),
      });
      const resolvedEmail = (data?.email || (channel === 'email' ? email.trim() : '')).trim().toLowerCase();
      setVerifyEmail(resolvedEmail);
      setSentTo(channel === 'email' ? email.trim() : e164);
      setStep('code');
      setCode('');
      if (data?.deliveredVia === 'email_fallback' && data?.message) {
        setInfo(data.message);
      } else {
        setInfo('If that account exists, a code is on the way.');
      }
    } catch (e) {
      setError(mapOtpError(e, { channel, creating: false }));
    } finally {
      setLoading(false);
    }
  };

  const verifyCode = async () => {
    setError('');
    const token = code.trim().replace(/\s/g, '');
    if (!token || token.length < 6) { setError('Enter the 6-digit code we sent.'); return; }
    setLoading(true);
    try {
      if (channel === 'sms') {
        const verified = await requestAuthOtp({
          action: 'verify',
          channel: 'sms',
          phone: sentTo || normalizePhoneE164(phone),
          token,
        });
        const session = verified?.session;
        if (!session?.access_token || !session?.refresh_token) {
          throw new Error('That code is invalid or expired. Request a new one.');
        }
        const { error: sessionErr } = await supabase.auth.setSession({
          access_token: session.access_token,
          refresh_token: session.refresh_token,
        });
        if (sessionErr) throw sessionErr;
      } else {
        const emailForVerify = verifyEmail || email.trim();
        if (!isValidEmail(emailForVerify)) {
          setError('That code is invalid or expired. Request a new one.');
          setLoading(false);
          return;
        }
        await verifyEmailOtpOnClient(supabase, { email: emailForVerify, token });
      }
      // onAuthStateChange will route into the app
    } catch (e) {
      setError(mapOtpError(e, { channel }));
      setLoading(false);
    }
  };

  return (
    <AuthShell
      topRight={PUBLIC_SIGNUP_ENABLED ? (
        <div style={{ fontSize: 14, color: 'rgba(255,255,255,0.75)' }}>
          New here?{' '}
          <button type="button" onClick={goToSignup} style={{ color: '#fff', fontWeight: 800, cursor: 'pointer', background: 'none', border: 'none', fontFamily: BRAND_FONT, fontSize: 14 }}>Start free →</button>
        </div>
      ) : null}
      footerItems={['Password-free', 'Cloud synced', 'Works everywhere']}
    >
      <div style={AUTH_CARD}>
        <h1 style={{ fontSize: 28, fontWeight: 800, letterSpacing: '-0.03em', color: '#F4F5F8', marginBottom: 8 }}>Welcome back</h1>
        <div style={{ fontSize: 16, color: '#C5C7D1', marginBottom: 24 }}>
          {step === 'identify'
            ? 'We’ll text or email you a one-time code — no password. Invited partners can sign in with their own email.'
            : `Enter the code we sent to ${maskDestination(channel, sentTo)}.`}
        </div>

        {step === 'identify' && (
          <>
            <ChannelToggle channel={channel} onChange={(c) => { setChannel(c); setError(''); setInfo(''); setVerifyEmail(''); }} />
            {channel === 'email' ? (
              <div style={{ marginBottom: 18 }}>
                <label htmlFor="login-email" style={AUTH_LABEL}>Email</label>
                <input
                  id="login-email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  type="email"
                  autoComplete="email"
                  onKeyDown={(e) => e.key === 'Enter' && sendCode()}
                  style={AUTH_INPUT}
                  {...focusBorder}
                />
              </div>
            ) : (
              <PhoneField
                value={phone}
                onChange={setPhone}
                label="Mobile number"
                onEnter={sendCode}
              />
            )}
          </>
        )}

        {step === 'code' && (
          <div style={{ marginBottom: 18 }}>
            <label htmlFor="login-code" style={AUTH_LABEL}>One-time code</label>
            <input
              id="login-code"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/[^\d]/g, '').slice(0, 8))}
              placeholder="6-digit code"
              inputMode="numeric"
              autoComplete="one-time-code"
              onKeyDown={(e) => e.key === 'Enter' && verifyCode()}
              style={{ ...AUTH_INPUT, letterSpacing: '0.2em', fontWeight: 700, fontSize: 18 }}
              {...focusBorder}
            />
            <button
              type="button"
              onClick={() => { setStep('identify'); setCode(''); setError(''); setInfo(''); setVerifyEmail(''); }}
              style={{
                marginTop: 10, background: 'none', border: 'none', color: BRAND_ACCENT,
                fontWeight: 700, fontSize: 13, cursor: 'pointer', fontFamily: BRAND_FONT, padding: 0,
              }}
            >
              ← Use a different {channel === 'email' ? 'email' : 'number'}
            </button>
          </div>
        )}

        {info && !error && (
          <div role="status" aria-live="polite" style={{
            background: 'rgba(125, 211, 252, 0.12)', border: '1px solid rgba(125, 211, 252, 0.28)', borderRadius: 12,
            padding: '12px 16px', fontSize: 14, color: '#7DD3FC', marginBottom: 16,
          }}
          >
            {info}
          </div>
        )}

        {error && (
          <div role="alert" aria-live="polite" style={{
            background: 'rgba(248, 113, 113, 0.12)', border: '1px solid rgba(248, 113, 113, 0.28)', borderRadius: 12,
            padding: '12px 16px', fontSize: 14, color: '#F87171', marginBottom: 16,
          }}
          >
            {error}
          </div>
        )}

        <button
          type="button"
          onClick={step === 'identify' ? sendCode : verifyCode}
          disabled={loading || (step === 'identify' ? !destination : !code.trim())}
          style={{ ...AUTH_CTA, opacity: loading ? 0.7 : 1, cursor: loading ? 'default' : 'pointer' }}
        >
          {loading
            ? (step === 'identify' ? 'Sending…' : 'Verifying…')
            : (step === 'identify' ? 'Send code →' : 'Sign in →')}
        </button>

        {step === 'code' && (
          <button
            type="button"
            disabled={loading}
            onClick={sendCode}
            style={{
              width: '100%', marginTop: 12, background: 'none', border: 'none',
              color: '#C5C7D1', fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: BRAND_FONT,
            }}
          >
            Resend code
          </button>
        )}
        <PrivacyTermsNotice action="signing in" />
      </div>
    </AuthShell>
  );
}

/**
 * Passwordless signup — choose Email or Text for OTP; email always collected for billing.
 */
export function SignupPage({ AuthShell, goToLogin }) {
  const [channel, setChannel] = useState('sms');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState('identify'); // identify | code
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [sentTo, setSentTo] = useState('');

  const sendCode = async () => {
    setError('');
    if (!name.trim()) { setError('Enter your DJ / business name.'); return; }
    if (!isValidEmail(email)) { setError('Enter a valid email (needed for billing & receipts).'); return; }
    if (channel === 'sms' && !normalizePhoneE164(phone)) {
      setError('Enter a valid mobile number for text codes.');
      return;
    }
    setLoading(true);
    try {
      const meta = {
        name: name.trim(),
        plan: 'trial',
        role: 'dj',
        preferred_auth: channel,
        billing_email: email.trim(),
      };
      const e164 = channel === 'sms' ? normalizePhoneE164(phone) : null;
      const data = await requestAuthOtp({
        action: 'send',
        channel,
        create: true,
        meta,
        email: email.trim(),
        ...(e164 ? { phone: e164 } : {}),
      });
      setSentTo(data?.deliveredVia === 'email_verify' || channel === 'email' ? email.trim() : e164);
      setStep('code');
      setCode('');
    } catch (e) {
      setError(mapOtpError(e, { channel, creating: true }));
    } finally {
      setLoading(false);
    }
  };

  const verifyCode = async () => {
    setError('');
    const token = code.trim().replace(/\s/g, '');
    if (!token || token.length < 6) { setError('Enter the 6-digit code we sent.'); return; }
    setLoading(true);
    try {
      const session = await verifyEmailOtpOnClient(supabase, {
        email: email.trim(),
        token,
      });

      // Attach billing email / metadata
      await supabase.auth.updateUser({
        data: {
          name: name.trim(),
          plan: 'trial',
          role: 'dj',
          preferred_auth: channel,
          billing_email: email.trim(),
        },
      }).catch(() => {});

      const started = await startCheckout({
        accessToken: session.access_token,
        name: name.trim(),
        email: email.trim(),
      });
      if (!started) {
        setLoading(false);
      }
    } catch (e) {
      setError(mapOtpError(e, { channel, creating: true }));
      setLoading(false);
    }
  };

  return (
    <AuthShell
      topRight={(
        <div style={{ fontSize: 14, color: 'rgba(255,255,255,0.75)' }}>
          Have an account?{' '}
          <button type="button" onClick={goToLogin} style={{ color: '#fff', fontWeight: 800, cursor: 'pointer', background: 'none', border: 'none', fontFamily: BRAND_FONT, fontSize: 14 }}>Sign in →</button>
        </div>
      )}
      footerItems={['Password-free', 'Cloud synced', 'Clients sign from any device']}
    >
      <div style={AUTH_CARD}>
        <h1 style={{ fontSize: 28, fontWeight: 800, letterSpacing: '-0.03em', color: '#F4F5F8', marginBottom: 16 }}>
          Create your account
        </h1>
        <p style={{ fontSize: 16, color: '#C5C7D1', marginBottom: 16, lineHeight: 1.5 }}>
          Public sign-up is closed. This screen is unused unless the owner reopens account creation.
        </p>

        {step === 'identify' && (
          <>
            <div style={{ fontSize: 13, color: PUBLIC_MUTED, marginBottom: 10, lineHeight: 1.45 }}>
              How should we send your sign-in codes?
            </div>
            <ChannelToggle channel={channel} onChange={(c) => { setChannel(c); setError(''); }} />

            <div style={{ marginBottom: 14 }}>
              <label htmlFor="signup-name" style={AUTH_LABEL}>Your DJ / Business Name</label>
              <input id="signup-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. DJ Smith" style={AUTH_INPUT} {...focusBorder} />
            </div>
            <div style={{ marginBottom: 14 }}>
              <label htmlFor="signup-email" style={AUTH_LABEL}>Email {channel === 'sms' ? '(billing & receipts)' : ''}</label>
              <input
                id="signup-email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                type="email"
                autoComplete="email"
                style={AUTH_INPUT}
                {...focusBorder}
              />
            </div>
            {channel === 'sms' && (
              <PhoneField value={phone} onChange={setPhone} label="Mobile number (for codes)" />
            )}
          </>
        )}

        {step === 'code' && (
          <div style={{ marginBottom: 18 }}>
            <div style={{ fontSize: 14, color: PUBLIC_MUTED, marginBottom: 14, lineHeight: 1.5 }}>
              We sent a code to <strong style={{ color: BRAND_INK }}>{maskDestination(channel, sentTo)}</strong>.
            </div>
            <label htmlFor="signup-code" style={AUTH_LABEL}>One-time code</label>
            <input
              id="signup-code"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/[^\d]/g, '').slice(0, 8))}
              placeholder="6-digit code"
              inputMode="numeric"
              autoComplete="one-time-code"
              onKeyDown={(e) => e.key === 'Enter' && verifyCode()}
              style={{ ...AUTH_INPUT, letterSpacing: '0.2em', fontWeight: 700, fontSize: 18 }}
              {...focusBorder}
            />
            <button
              type="button"
              onClick={() => { setStep('identify'); setCode(''); setError(''); }}
              style={{
                marginTop: 10, background: 'none', border: 'none', color: BRAND_ACCENT,
                fontWeight: 700, fontSize: 13, cursor: 'pointer', fontFamily: BRAND_FONT, padding: 0,
              }}
            >
              ← Edit details
            </button>
          </div>
        )}

        {error && (
          <div style={{
            background: 'rgba(248, 113, 113, 0.12)', border: '1px solid rgba(248, 113, 113, 0.28)', borderRadius: 12,
            padding: '12px 16px', fontSize: 14, color: '#F87171', marginBottom: 16,
          }}
          >
            {error}
          </div>
        )}

        <button
          type="button"
          onClick={step === 'identify' ? sendCode : verifyCode}
          disabled={loading}
          style={{ ...AUTH_CTA, opacity: loading ? 0.7 : 1, cursor: loading ? 'default' : 'pointer' }}
        >
          {loading
            ? (step === 'identify' ? 'Sending code…' : 'Creating account…')
            : (step === 'identify' ? 'Send code →' : 'Verify & continue →')}
        </button>

        {step === 'code' && (
          <button
            type="button"
            disabled={loading}
            onClick={sendCode}
            style={{
              width: '100%', marginTop: 12, background: 'none', border: 'none',
              color: '#C5C7D1', fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: BRAND_FONT,
            }}
          >
            Resend code
          </button>
        )}

        <PrivacyTermsNotice action="creating an account" style={{ textAlign: 'center' }} />
      </div>
    </AuthShell>
  );
}

/**
 * Link / verify a phone number for SMS login (Account & Brand).
 * Requires an existing signed-in session.
 */
export function PhoneLoginSetup({ profilePhone, onProfilePhone }) {
  const [phone, setPhone] = useState(() => formatPhoneInput(profilePhone || ''));
  const [code, setCode] = useState('');
  const [step, setStep] = useState('idle'); // idle | code | done
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [sentTo, setSentTo] = useState('');

  const sendCode = async () => {
    setError('');
    setNote('');
    const e164 = normalizePhoneE164(phone);
    if (!e164) { setError('Enter a valid mobile number.'); return; }
    setLoading(true);
    try {
      const { error: updErr } = await supabase.auth.updateUser({ phone: e164 });
      if (updErr) {
        setError(mapOtpError(updErr, { channel: 'sms' }));
        setLoading(false);
        return;
      }
      setSentTo(e164);
      setStep('code');
      setCode('');
      setNote(`We texted a code to ${maskDestination('sms', e164)}.`);
    } catch (e) {
      setError(mapOtpError(e, { channel: 'sms' }));
    } finally {
      setLoading(false);
    }
  };

  const verify = async () => {
    setError('');
    const token = code.trim().replace(/\s/g, '');
    if (!token || token.length < 6) { setError('Enter the 6-digit code.'); return; }
    setLoading(true);
    try {
      const { error: verifyErr } = await supabase.auth.verifyOtp({
        phone: sentTo || normalizePhoneE164(phone),
        token,
        type: 'phone_change',
      });
      if (verifyErr) {
        // Some projects use type sms for the same flow
        const retry = await supabase.auth.verifyOtp({
          phone: sentTo || normalizePhoneE164(phone),
          token,
          type: 'sms',
        });
        if (retry.error) {
          setError(mapOtpError(verifyErr, { channel: 'sms' }));
          setLoading(false);
          return;
        }
      }
      const e164 = sentTo || normalizePhoneE164(phone);
      if (typeof onProfilePhone === 'function') onProfilePhone(e164);
      setStep('done');
      setNote('Phone verified — you can sign in with Text message next time.');
    } catch (e) {
      setError(mapOtpError(e, { channel: 'sms' }));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ marginTop: 16, paddingTop: 16, borderTop: '1px solid rgba(255,255,255,0.12)' }}>
      <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 8, color: '#F4F5F8' }}>Text message login</div>
      <div style={{ fontSize: 14, color: '#C5C7D1', marginBottom: 12, lineHeight: 1.45 }}>
        Verify your mobile so you can get a login code by text (same number every time).
      </div>
      {step !== 'done' && (
        <>
          <label htmlFor="profile-phone" style={{ display: 'block', fontSize: 14, fontWeight: 700, marginBottom: 8, color: '#C5C7D1' }}>Mobile number</label>
          <input
            id="profile-phone"
            value={phone}
            onChange={(e) => setPhone(formatPhoneInput(e.target.value))}
            placeholder="(555) 000-0000"
            type="tel"
            style={{
              width: '100%', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 16,
              padding: '12px 16px', fontSize: 16, fontFamily: BRAND_FONT, marginBottom: 8, boxSizing: 'border-box', color: '#F4F5F8', minHeight: 44,
            }}
          />
          {step === 'code' && (
            <>
              <label htmlFor="profile-phone-code" style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Verification code</label>
              <input
                id="profile-phone-code"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/[^\d]/g, '').slice(0, 8))}
                placeholder="6-digit code"
                inputMode="numeric"
                style={{
                  width: '100%', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 16,
                  padding: '12px 16px', fontSize: 16, fontWeight: 700, letterSpacing: '0.15em',
                  fontFamily: BRAND_FONT, marginBottom: 8, boxSizing: 'border-box', color: '#F4F5F8', minHeight: 44,
                }}
              />
            </>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={step === 'code' ? verify : sendCode}
            style={{
              border: 'none', borderRadius: 10, padding: '10px 14px', cursor: loading ? 'default' : 'pointer',
              background: BRAND_ACCENT, color: '#fff', fontWeight: 800, fontSize: 13, fontFamily: BRAND_FONT,
              opacity: loading ? 0.7 : 1,
            }}
          >
            {loading ? 'Working…' : (step === 'code' ? 'Verify code' : 'Send verification text')}
          </button>
        </>
      )}
      {error && <div style={{ marginTop: 10, fontSize: 12, color: '#DC2626' }}>{error}</div>}
      {note && <div style={{ marginTop: 10, fontSize: 12, color: '#2FBF6B', fontWeight: 600 }}>{note}</div>}
    </div>
  );
}

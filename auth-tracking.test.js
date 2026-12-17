/**
 * Automated API & security tests for Login, Registration, Student OTP, and Order Tracking.
 *
 * Usage (run manually after starting MariaDB/MySQL and the Express server):
 *   1. Ensure .env is configured (NODE_ENV=development, DB_*, JWT_SECRET) and server is running on http://localhost:3000
 *   2. Run: node tests/auth-tracking.test.js   (or: npm run test:auth-tracking)
 *
 * Optional: set TEST_BASE_URL=http://localhost:3000 if using a custom port.
 */
const assert = require('node:assert/strict');
const { describe, it } = require('node:test');

const BASE_URL = process.env.TEST_BASE_URL || 'http://localhost:3000';

async function request(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  const res = await fetch(`${BASE_URL}${path}`, { ...options, headers });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

describe('OHO COFFE CO. Auth, Student OTP & Order Tracking Security', () => {
  const unique = Date.now();
  const customerA = {
    name: 'Test Customer One',
    email: `customer.a.${unique}@example.com`,
    password: 'StrongPassword!1',
  };
  const customerB = {
    name: 'Test Customer Two',
    email: `customer.b.${unique}@example.com`,
    password: 'StrongPassword!2',
  };
  let tokenA = null;
  let tokenB = null;

  it('1. Rejects weak registration password and client-spoofed student verification', async () => {
    const weakRes = await request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: customerA.name,
        email: customerA.email,
        password: 'password',
      }),
    });
    assert.equal(weakRes.status, 400);

    // Attempt to spoof student status without a server-issued studentVerificationToken
    const spoofRes = await request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: customerA.name,
        email: customerA.email,
        password: customerA.password,
        isVerifiedStudent: true,
        uniEmail: 'spoof@pucit.edu.pk',
      }),
    });
    assert.equal(spoofRes.status, 201);
    assert.ok(spoofRes.body.token);
    assert.equal(spoofRes.body.user.role, 'customer');
    assert.equal(spoofRes.body.user.isVerifiedStudent, false);
    assert.equal(spoofRes.body.user.uniEmail, '');
    assert.equal(spoofRes.body.user.password_hash, undefined);
    tokenA = spoofRes.body.token;
  });

  it('2. Prevents duplicate email registration with 409', async () => {
    const dupRes = await request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(customerA),
    });
    assert.equal(dupRes.status, 409);
  });

  it('3. Logs in valid customer and registers second customer', async () => {
    const loginRes = await request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: customerA.email, password: customerA.password }),
    });
    assert.equal(loginRes.status, 200);
    assert.ok(loginRes.body.token);
    assert.equal(loginRes.body.user.email, customerA.email);
    tokenA = loginRes.body.token;

    const regB = await request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(customerB),
    });
    assert.equal(regB.status, 201);
    tokenB = regB.body.token;
  });

  it('4. Rejects incorrect password with 401', async () => {
    const badPass = await request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: customerA.email, password: 'WrongPassword!9' }),
    });
    assert.equal(badPass.status, 401);
  });

  it('5. Rejects invalid or missing login details with 400', async () => {
    const emptyRes = await request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: '', password: '' }),
    });
    assert.equal(emptyRes.status, 400);

    const badEmailRes = await request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'not-an-email', password: 'SomePassword!1' }),
    });
    assert.equal(badEmailRes.status, 400);
  });

  it('6. Authenticates JWT via GET /api/auth/me and rejects unauthorized requests', async () => {
    const noToken = await request('/api/auth/me');
    assert.equal(noToken.status, 401);

    const badToken = await request('/api/auth/me', {
      headers: { Authorization: 'Bearer invalid.jwt.token' },
    });
    assert.equal(badToken.status, 401);

    const meRes = await request('/api/auth/me', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(meRes.status, 200);
    assert.equal(meRes.body.user.email, customerA.email);
  });

  it('7. Enforces student OTP flow and rejects student tokens as login tokens', async () => {
    const uniEmail = `student.${unique}@pucit.edu.pk`;
    const sendRes = await request('/api/auth/student-otp/send', {
      method: 'POST',
      body: JSON.stringify({ uniEmail }),
    });
    assert.equal(sendRes.status, 200);
    assert.equal(sendRes.body.demoMode, true);
    assert.match(String(sendRes.body.code), /^\d{6}$/);

    // Resend cooldown check
    const resendRes = await request('/api/auth/student-otp/send', {
      method: 'POST',
      body: JSON.stringify({ uniEmail }),
    });
    assert.equal(resendRes.status, 429);

    // Wrong OTP attempt
    const wrongOtp = await request('/api/auth/student-otp/verify', {
      method: 'POST',
      body: JSON.stringify({ uniEmail, code: '000000' }),
    });
    assert.equal(wrongOtp.status, 400);

    // Correct OTP
    const verifyRes = await request('/api/auth/student-otp/verify', {
      method: 'POST',
      body: JSON.stringify({ uniEmail, code: sendRes.body.code }),
    });
    assert.equal(verifyRes.status, 200);
    assert.ok(verifyRes.body.studentVerificationToken);

    // Student verification token must NOT be accepted as a session token
    const tokenConfusion = await request('/api/auth/me', {
      headers: { Authorization: `Bearer ${verifyRes.body.studentVerificationToken}` },
    });
    assert.equal(tokenConfusion.status, 401);

    // Register a verified student account using the single-use token
    const verifiedStudentEmail = `verified.stu.${unique}@example.com`;
    const regStu = await request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Verified Student',
        email: verifiedStudentEmail,
        password: 'StrongPassword!3',
        studentVerificationToken: verifyRes.body.studentVerificationToken,
      }),
    });
    assert.equal(regStu.status, 201);
    assert.equal(regStu.body.user.isVerifiedStudent, true);
    assert.equal(regStu.body.user.uniEmail, uniEmail);

    // Reusing the same studentVerificationToken for another account must be rejected
    const replayReg = await request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Replay Student',
        email: `replay.stu.${unique}@example.com`,
        password: 'StrongPassword!4',
        studentVerificationToken: verifyRes.body.studentVerificationToken,
      }),
    });
    assert.equal(replayReg.status, 400);

    // Requesting a new OTP for the already-verified university email must be rejected (409)
    const dupUniSend = await request('/api/auth/student-otp/send', {
      method: 'POST',
      body: JSON.stringify({ uniEmail }),
    });
    assert.equal(dupUniSend.status, 409);
  });

  it('8. Supports public order tracking without exposing private PII', async () => {
    // Seeded order OHO-1042 belongs to hamza.raza@gmail.com
    const pubTrack = await request('/api/orders/track/OHO-1042');
    assert.equal(pubTrack.status, 200);
    assert.equal(pubTrack.body.id, 'OHO-1042');
    assert.equal(pubTrack.body.accessLevel, 'public');
    assert.equal(pubTrack.body.isOwner, false);
    assert.ok(pubTrack.body.orderStatus);
    assert.ok(pubTrack.body.progress);
    assert.equal(pubTrack.body.customerEmail, undefined);
    assert.equal(pubTrack.body.customerName, undefined);
    assert.equal(pubTrack.body.delivery, undefined);

    // Even a different logged-in customer must NOT receive private PII on /track/:id
    const otherTrack = await request('/api/orders/track/OHO-1042', {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.equal(otherTrack.status, 200);
    assert.equal(otherTrack.body.isOwner, false);
    assert.equal(otherTrack.body.delivery, undefined);
  });

  it('9. Rejects invalid order IDs (400) and missing order IDs (404)', async () => {
    const invalidRes = await request('/api/orders/track/INVALID_ID');
    assert.equal(invalidRes.status, 400);

    const missingRes = await request('/api/orders/track/OHO-999999');
    assert.equal(missingRes.status, 404);
  });

  it('10. Prevents IDOR on private customer order endpoints (/api/orders/my/:id)', async () => {
    const unauthMy = await request('/api/orders/my');
    assert.equal(unauthMy.status, 401);

    // Customer B must get 403 Forbidden trying to read seeded order OHO-1042
    const idorAttempt = await request('/api/orders/my/OHO-1042', {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.equal(idorAttempt.status, 403);
  });
});

import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  MAX_DONATION_INR,
  MIN_DONATION_INR,
  RAZORPAY_CHECKOUT_SCRIPT_URL,
  startDonationCheckout,
} from '../src/lib/razorpay.ts';
import SupportGoalWidget from '../src/components/SupportGoalWidget.tsx';

const ROOT = path.resolve(process.cwd());

describe('PokéLegends — Razorpay Standard Checkout & Supabase Donations Pipeline (/donate)', () => {
  it('defines Migration 068 with month_key, safe public monthly_donation_totals view, and strict RLS', () => {
    const sql068 = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/068_donations_month_key_and_view.sql'),
      'utf8'
    );
    expect(sql068).toContain('CREATE TABLE IF NOT EXISTS public.donations');
    expect(sql068).toContain('amount_inr INTEGER NOT NULL CHECK (amount_inr >= 20)');
    expect(sql068).toContain('month_key TEXT');
    expect(sql068).toContain('CREATE OR REPLACE VIEW public.monthly_donation_totals');
    expect(sql068).toContain('GRANT SELECT ON public.monthly_donation_totals TO anon, authenticated');
    expect(sql068).toContain('ENABLE ROW LEVEL SECURITY');
    expect(sql068).toContain('get_monthly_donation_total');
  });

  it('implements create-razorpay-order and verify-razorpay-payment Edge Functions cleanly without secret leaks', () => {
    const createFn = fs.readFileSync(
      path.join(ROOT, 'supabase/functions/create-razorpay-order/index.ts'),
      'utf8'
    );
    const verifyFn = fs.readFileSync(
      path.join(ROOT, 'supabase/functions/verify-razorpay-payment/index.ts'),
      'utf8'
    );

    expect(createFn).toContain("Deno.env.get('RAZORPAY_KEY_ID')");
    expect(createFn).toContain("Deno.env.get('RAZORPAY_KEY_SECRET')");
    expect(createFn).toContain('https://api.razorpay.com/v1/orders');
    expect(createFn).toContain('amountInr * 100');
    expect(createFn).toContain("from('donations').insert");
    expect(createFn).toContain('orderId:');
    expect(createFn).toContain('keyId:');
    expect(createFn).toContain('monthKey');

    expect(verifyFn).toContain("Deno.env.get('RAZORPAY_KEY_SECRET')");
    expect(verifyFn).toContain('crypto.subtle.importKey');
    expect(verifyFn).toContain("hash: 'SHA-256'");
    expect(verifyFn).toContain("status: 'paid'");
    expect(verifyFn).toContain('success: true');
    expect(verifyFn).toContain('updatedTotal:');
    expect(verifyFn).toContain('supporterCount:');

    // Zero RAZORPAY_KEY_SECRET references in frontend source!
    const razorpayClient = fs.readFileSync(path.join(ROOT, 'src/lib/razorpay.ts'), 'utf8');
    const donateSrc = fs.readFileSync(path.join(ROOT, 'src/pages/Donate.tsx'), 'utf8');
    expect(razorpayClient).not.toContain('VITE_RAZORPAY_KEY_SECRET');
    expect(donateSrc).not.toContain('RAZORPAY_KEY_SECRET');
    expect(razorpayClient).toContain('create-razorpay-order');
    expect(razorpayClient).toContain('verify-razorpay-payment');
    expect(razorpayClient).toContain('#f59e0b');
    expect(razorpayClient).toContain('upi: true');
    expect(donateSrc).toContain('OPENING PAYMENT...');
    expect(donateSrc).toContain('SCAN TO PAY VIA UPI • ₹{effectiveAmount}');
  });

  it('enforces integer rupee bounds (₹20–₹100,000) and supports instant goal override updates', async () => {
    expect(MIN_DONATION_INR).toBe(20);
    expect(MAX_DONATION_INR).toBe(100000);
    expect(RAZORPAY_CHECKOUT_SCRIPT_URL).toBe('https://checkout.razorpay.com/v1/checkout.js');

    const tooLow = await startDonationCheckout({ amountInr: 19 });
    expect(tooLow.ok).toBe(false);

    const tooHigh = await startDonationCheckout({ amountInr: 100001 });
    expect(tooHigh.ok).toBe(false);

    const fractional = await startDonationCheckout({ amountInr: 50.5 });
    expect(fractional.ok).toBe(false);

    const html = renderToStaticMarkup(
      React.createElement(SupportGoalWidget, {
        initialTotalInr: 400,
        initialDonorCount: 5,
        initialMonthLabel: 'December',
        overrideTotalInr: 400,
        overrideDonorCount: 5,
      })
    );
    expect(html).toContain('₹400');
    expect(html).toContain('₹2,000');
    expect(html).toContain('20% Funded');
  });
});

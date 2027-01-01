import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import DonateSupportModal from '../src/components/DonateSupportModal.tsx';
import { SERVER_GOAL_INR, buildUpiDeepLink } from '../src/config/donations.js';
import { formatSupporterName, getServerGoalProgress } from '../src/services/donationService.js';

describe('Donate / Support modal', () => {
  it('shows the right status text and percentage at each stage of the goal', () => {
    expect(SERVER_GOAL_INR).toBe(3000);
    expect(getServerGoalProgress(0)).toMatchObject({
      percent: 0,
      message: "Be the first trainer to fuel this month's servers!",
    });
    expect(getServerGoalProgress(1050)).toMatchObject({
      percent: 35,
      message: "₹1,950 more to cover this month's server bill!",
    });
    // Edges: barely started is not 0%, almost done is not 100%
    expect(getServerGoalProgress(20).percent).toBe(1);
    expect(getServerGoalProgress(2999)).toMatchObject({ percent: 99 });
    expect(getServerGoalProgress(2999).message).toContain('₹1 more');
    expect(getServerGoalProgress(3600)).toMatchObject({ percent: 120, barPercent: 100 });
    expect(getServerGoalProgress(3600).message).toContain('goal reached');
  });

  it('never puts a different amount in the UPI link than the one entered', () => {
    expect(buildUpiDeepLink({ upiId: 'a@b', amountInr: '250' })).toContain('&am=250&');
    expect(buildUpiDeepLink({ upiId: 'a@b', amountInr: '5' })).not.toContain('&am=');
    expect(buildUpiDeepLink({ upiId: 'a@b', amountInr: '' })).not.toContain('&am=');
  });

  it('formats supporter names without doubling the @', () => {
    expect(formatSupporterName('ash')).toBe('@ash');
    expect(formatSupporterName('@ash')).toBe('@ash');
    expect(formatSupporterName(null)).toBe('Anonymous Trainer');
  });

  it('renders only when open, and hides the supporters strip when there are none', () => {
    const render = (open) =>
      renderToStaticMarkup(React.createElement(DonateSupportModal, { open, onClose: () => {} }));
    expect(render(false)).toBe('');
    const html = render(true);
    expect(html).toContain('CHOOSE YOUR TRAINER EDITION');
    expect(html).toContain('data-testid="donate-upi-qr"');
    expect(html).toContain('Add Me to the Bar');
    expect(html).not.toContain('donate-supporters');
  });

  it('keeps utr_ref private and public inserts pending in the migration', () => {
    const sql = readFileSync('supabase/migrations/074_donations_upi_verification.sql', 'utf8');
    expect(sql).toContain('ENABLE ROW LEVEL SECURITY');
    expect(sql).toContain("USING (status = 'verified')");
    expect(sql).toContain("status = 'pending'");
    for (const grant of sql.match(/GRANT SELECT \([^)]*\)/g)) {
      expect(grant).not.toContain('utr_ref');
    }
  });
});

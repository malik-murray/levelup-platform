import type { SupabaseClient } from '@supabase/supabase-js';
import type { RemovedTransaction, Transaction } from 'plaid';
import {
    categorizeTransaction,
    categorizeTransactionsBatch,
    type TransactionToCategorize,
} from '@/lib/financial-concierge/categoryEngine';
import {
    mapPlaidAmount,
    parsePlaidDatetime,
    snapshotPlaidPfc,
} from '@/lib/plaid/plaidTransactionUtils';
import { getServiceRoleSupabase } from '@/lib/auth/getAuthenticatedUser';
import { drainReviewNotifications } from '@/lib/finance/review-push';

export type PlaidSyncStats = {
    added: number;
    modified: number;
    removed: number;
    pending_inserted: number;
    pending_merged_to_posted: number;
    duplicate_posted_skipped: number;
    notifications_sent: number;
};

export type PlaidAccountIdMap = Map<string, string>;

function emptyStats(): PlaidSyncStats {
    return {
        added: 0,
        modified: 0,
        removed: 0,
        pending_inserted: 0,
        pending_merged_to_posted: 0,
        duplicate_posted_skipped: 0,
        notifications_sent: 0,
    };
}

function mapPlaidAccountType(
    type: string,
    subtype: string | null
): 'checking' | 'savings' | 'credit' | 'cash' | 'investment' | 'other' {
    if (type === 'depository') {
        if (subtype === 'checking') return 'checking';
        if (subtype === 'savings') return 'savings';
        return 'checking';
    }
    if (type === 'credit') return 'credit';
    if (type === 'investment' || type === 'brokerage') return 'investment';
    return 'other';
}

export async function syncPlaidAccountsForItem(params: {
    supabase: SupabaseClient;
    userId: string;
    plaidItemDbId: string;
    accessToken: string;
    plaidClient: import('plaid').PlaidApi;
}): Promise<number> {
    const { supabase, userId, plaidItemDbId, accessToken, plaidClient } = params;
    const accountsResponse = await plaidClient.accountsGet({ access_token: accessToken });
    let count = 0;

    for (const plaidAccount of accountsResponse.data.accounts) {
        const { data: existingAccount } = await supabase
            .from('accounts')
            .select('id, name')
            .eq('plaid_account_id', plaidAccount.account_id)
            .eq('user_id', userId)
            .maybeSingle();

        const liveBalance = plaidAccount.balances.current ?? 0;

        if (existingAccount) {
            // Refresh live balance only. Keep the user-chosen name — Plaid's official
            // account nickname (e.g. "Spending Account") was overwriting renames.
            // starting_balance stores the institution current balance for Plaid rows;
            // the UI treats it as a live balance and does not add transaction nets on top.
            const {error}=await supabase
                .from('accounts')
                .update({
                    type: mapPlaidAccountType(plaidAccount.type, plaidAccount.subtype),
                    starting_balance: liveBalance,
                    plaid_item_id: plaidItemDbId,
                    user_id: userId,
                })
                .eq('id', existingAccount.id).eq('user_id',userId);
            if(error)throw Error('Bank account refresh failed.');
        } else {
            const { error } = await supabase.from('accounts').insert({
                name: plaidAccount.name,
                type: mapPlaidAccountType(plaidAccount.type, plaidAccount.subtype),
                starting_balance: liveBalance,
                plaid_account_id: plaidAccount.account_id,
                plaid_item_id: plaidItemDbId,
                user_id: userId,
            });
            if(error)throw Error('Bank account insert failed.');
            count++;
        }
    }

    return accountsResponse.data.accounts.length;
}

export async function buildPlaidAccountIdMap(
    supabase: SupabaseClient,
    plaidItemDbId: string
): Promise<PlaidAccountIdMap> {
    const { data: accounts } = await supabase
        .from('accounts')
        .select('id, plaid_account_id')
        .eq('plaid_item_id', plaidItemDbId);

    const map = new Map<string, string>();
    for (const row of accounts ?? []) {
        if (row.plaid_account_id) {
            map.set(row.plaid_account_id, row.id);
        }
    }
    return map;
}

function buildRowFromPlaid(params: {
    plaidTransaction: Transaction;
    userId: string;
    accountId: string;
    plaidItemDbId: string;
    preserveNotifiedAt?: string | null;
    preserveOriginalPendingId?: string | null;
    existingId?: string;
}): Record<string, unknown> {
    const { plaidTransaction, userId, accountId, plaidItemDbId } = params;
    const amount = mapPlaidAmount(plaidTransaction.amount);
    const pfc = snapshotPlaidPfc(plaidTransaction);
    // Paying off a credit card (or a buy-now-pay-later plan) settles spend that already
    // happened when the card was swiped - it isn't new spend itself, regardless of whether
    // the card is connected in Plaid. Treat it like an internal transfer so it doesn't get
    // double-counted in budgets/insights.
    const isCardPayoff =
        pfc?.detailed === 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT' || pfc?.detailed === 'LOAN_PAYMENTS_BNPL';
    // Plaid already tells us these are transfers (brokerage/investment account moves,
    // account-to-account transfers, etc.) via personal_finance_category.primary - the
    // categorizer already skips auto-labeling them (see SKIP_DETAILED_PREFIXES in
    // plaidPfcToLeafCategoryName.ts), but that signal never made it to is_transfer, so these
    // were being counted as real income/spend in budgets.
    const isPlaidTransfer = pfc?.primary === 'TRANSFER_IN' || pfc?.primary === 'TRANSFER_OUT';

    const originalPending =
        params.preserveOriginalPendingId ??
        (plaidTransaction.pending
            ? plaidTransaction.transaction_id
            : plaidTransaction.pending_transaction_id);

    const row: Record<string, unknown> = {
        user_id: userId,
        account_id: accountId,
        plaid_item_id: plaidItemDbId,
        plaid_transaction_id: plaidTransaction.transaction_id,
        pending_transaction_id: plaidTransaction.pending_transaction_id,
        original_pending_transaction_id: originalPending,
        date: plaidTransaction.date,
        transaction_datetime: parsePlaidDatetime(plaidTransaction),
        amount,
        name: plaidTransaction.name || null,
        note: plaidTransaction.merchant_name || null,
        person: 'Malik',
        pending: plaidTransaction.pending,
        iso_currency_code: plaidTransaction.iso_currency_code,
        payment_channel: plaidTransaction.payment_channel,
        plaid_category: plaidTransaction.category
            ? { category: plaidTransaction.category, category_id: plaidTransaction.category_id }
            : null,
        plaid_personal_finance_category: pfc,
        raw_plaid_transaction: plaidTransaction as unknown as Record<string, unknown>,
        synced_from_plaid: true,
        removed_at: null,
    };

    if (isCardPayoff || isPlaidTransfer) {
        row.is_transfer = true;
    }

    if (params.preserveNotifiedAt != null) {
        row.notified_at = params.preserveNotifiedAt;
    }

    return row;
}

/**
 * Durable safety net: categorize any still-uncategorized synced transactions for an item.
 * Ingest categorizes on insert, but the "modified" branch preserves the existing category
 * without re-running categorization — so a row Plaid modifies before it was ever categorized
 * (or any insert-time miss) can linger with no category, which quietly rots the budget
 * baseline. Running this after each sync keeps categorization durable. Idempotent: rows that
 * resolve drop out of future sweeps; the small residue with no usable Plaid label / rule is
 * retried cheaply. Capped so a huge initial backfill sweeps incrementally across syncs.
 */
export async function categorizeUncategorizedSyncedForItem(params: {
    supabase: SupabaseClient;
    userId: string;
    plaidItemDbId: string;
    limit?: number;
}): Promise<number> {
    const { supabase, userId, plaidItemDbId } = params;
    const limit = params.limit ?? 1000;

    const { data, error } = await supabase
        .from('transactions')
        .select('id, name, note, amount, date, plaid_personal_finance_category')
        .eq('user_id', userId)
        .eq('plaid_item_id', plaidItemDbId)
        .eq('synced_from_plaid', true)
        .is('category_id', null)
        .is('review_confirmed_at',null)
        .is('removed_at', null)
        .limit(limit);

    if (error || !data || data.length === 0) return 0;

    const toCategorize: TransactionToCategorize[] = data.map((row) => ({
        id: row.id as string,
        name: (row.name as string | null) ?? null,
        note: (row.note as string | null) ?? null,
        amount: row.amount as number,
        date: row.date as string,
        plaid_personal_finance_category:
            (row.plaid_personal_finance_category as TransactionToCategorize['plaid_personal_finance_category']) ??
            null,
    }));

    const results = await categorizeTransactionsBatch(toCategorize, {
        supabase,
        userId,
        persistToTransaction: true,
    });

    let categorized = 0;
    for (const result of results.values()) {
        if (result?.category_id) categorized += 1;
    }
    return categorized;
}

/**
 * All live, manual and backfill ingestion share this path. The service-role RPC validates
 * item/account ownership, atomically stages an unseen transaction, or updates a prior record.
 * An error stops cursor advancement so the same batch can be replayed safely.
 */
export async function processPlaidSyncBatch(params: {
    supabase: SupabaseClient;
    userId: string;
    plaidItemDbId: string;
    accountIdMap: PlaidAccountIdMap;
    added: Transaction[];
    modified: Transaction[];
    removed: RemovedTransaction[];
}): Promise<PlaidSyncStats> {
    const stats=emptyStats();
    const {supabase,userId,plaidItemDbId,accountIdMap}=params;
    const admin=getServiceRoleSupabase();
    for(const removed of params.removed){
        const r=await admin.rpc('levelupos_ingest_transaction_review',{p_owner:userId,p_item:plaidItemDbId,p_row:{},p_removed:removed.transaction_id});
        if(r.error)throw Error('Bank removal could not be staged; retry required.');
        stats.removed++;
    }
    for(const plaidTransaction of [...params.modified,...params.added]){
        const accountId=accountIdMap.get(plaidTransaction.account_id);
        if(!accountId)throw Error('Bank account mapping unavailable; retry required.');
        const row=buildRowFromPlaid({plaidTransaction,userId,accountId,plaidItemDbId});
        // Existing rules and merchant mappings only suggest a category. No AI and no ledger write.
        let suggested:string|null=null;
        try{
            const result=await categorizeTransaction({
                name:plaidTransaction.name||null,note:plaidTransaction.merchant_name||null,
                amount:mapPlaidAmount(plaidTransaction.amount),date:plaidTransaction.date,
                plaid_personal_finance_category:snapshotPlaidPfc(plaidTransaction)
            },{supabase,userId,persistToTransaction:false,enableML:false});
            suggested=result?.category_id??null;
        }catch{/* A suggestion failure must never drop the bank transaction. */}
        const r=await admin.rpc('levelupos_ingest_transaction_review',{p_owner:userId,p_item:plaidItemDbId,p_row:row,p_suggested:suggested});
        if(r.error)throw Error('Transaction review staging failed; retry required.');
        if(r.data==='staged_new'){stats.added++;if(plaidTransaction.pending)stats.pending_inserted++;}
        else if(r.data==='posted'){stats.pending_merged_to_posted++;stats.modified++;}
        else stats.modified++;
    }
    // Webhooks deliver immediately after staging; cron retries undelivered alerts.
    try{stats.notifications_sent=await drainReviewNotifications(admin,userId);}catch{/* Persistent inbox remains available. */}
    return stats;
}

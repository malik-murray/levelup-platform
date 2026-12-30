import { NextRequest, NextResponse } from 'next/server';
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { generateBudgetPlan } from '@/lib/financial-concierge/budgetEngine';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

/**
 * POST /api/financial-concierge/generate-budget
 * Generate a budget plan for a given month
 */
export async function POST(request: NextRequest) {
    try {
        const cookieStore = await cookies();
        const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
            cookies: {
                get(name: string) {
                    return cookieStore.get(name)?.value;
                },
                set(name: string, value: string, options: CookieOptions) {
                    try {
                        cookieStore.set(name, value, options);
                    } catch (error) {
                        // The `set` method was called from a Server Component or API route.
                        // This can be ignored if you have middleware refreshing user sessions.
                    }
                },
                remove(name: string, options: CookieOptions) {
                    try {
                        cookieStore.set(name, '', { ...options, maxAge: 0 });
                    } catch (error) {
                        // Same as above
                    }
                },
            },
        });

        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError || !user) {
            return NextResponse.json(
                { error: 'Unauthorized' },
                { status: 401 }
            );
        }

        const body = await request.json();
        const { month, source_data_days, savings_goal, investing_goal } = body;

        if (!month) {
            return NextResponse.json(
                { error: 'Missing required field: month (YYYY-MM format)' },
                { status: 400 }
            );
        }

        const toGoal = (v: unknown): number | undefined => {
            const n = typeof v === 'number' ? v : parseFloat(String(v));
            return Number.isFinite(n) && n >= 0 ? n : undefined;
        };

        const budgetPlan = await generateBudgetPlan({
            userId: user.id,
            month,
            // Omit to baseline off the recent ~6-month window (engine default); only pass an
            // explicit window when the caller requests one.
            sourceDataDays: source_data_days || undefined,
            // Explicit monthly goals from the generate form; omitted values fall back to the survey.
            savingsGoal: toGoal(savings_goal),
            investingGoal: toGoal(investing_goal),
        });

        return NextResponse.json({
            success: true,
            budget_plan: budgetPlan,
            message: 'Budget plan generated successfully',
        });
    } catch (error) {
        console.error('Error generating budget:', error);
        return NextResponse.json(
            { error: error instanceof Error ? error.message : 'Failed to generate budget' },
            { status: 500 }
        );
    }
}



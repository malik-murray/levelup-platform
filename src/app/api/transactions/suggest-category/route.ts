import { NextRequest, NextResponse } from 'next/server';
import { suggestLocalCategory } from '@/lib/financial-concierge/localCategorySuggestion';
import { cookies } from 'next/headers';
import { createServerClient, type CookieOptions } from '@supabase/ssr';

type SuggestCategoryRequest = {
    transactionName: string;
    amount: number;
    date?: string;
};

/** Suggests a category locally; transaction details never leave this application. */
export async function POST(request: NextRequest) {
    try {
        const body: SuggestCategoryRequest = await request.json();

        if (typeof body?.transactionName !== 'string' || !body.transactionName.trim() || body.transactionName.length > 500 || typeof body.amount !== 'number' || !Number.isFinite(body.amount)) {
            return NextResponse.json(
                { error: 'transactionName and amount are required' },
                { status: 400 }
            );
        }

        // Get authenticated user from cookies
        const cookieStore = await cookies();
        const supabase = createServerClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL!,
            process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
            {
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
            }
        );

        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError || !user) {
            return NextResponse.json(
                { error: 'Unauthorized - you must be logged in' },
                { status: 401 }
            );
        }

        // Fetch all budgetable categories (kind='category', not groups) for this user
        const { data: categories, error: categoriesError } = await supabase
            .from('categories')
            .select('id, name, type, parent_id')
            .eq('user_id', user.id)
            .eq('kind', 'category')
            .eq('is_archived', false)
            .order('name');

        if (categoriesError) {
            console.error('Error fetching suggestion categories');
            return NextResponse.json(
                { error: 'Failed to fetch categories' },
                { status: 500 }
            );
        }

        if (!categories || categories.length === 0) {
            return NextResponse.json({
                categoryId: null,
                categoryName: null,
                confidence: 0,
                reasoning: 'No categories available',
            });
        }

        // Read only the authenticated owner's learned merchant mappings.
        const { data: mappings } = await supabase.from('merchant_mappings')
            .select('merchant_name, category_id').eq('user_id', user.id);
        return NextResponse.json(suggestLocalCategory(body.transactionName, body.amount, categories, mappings ?? []));
    } catch {
        console.error('Category suggestion failed');
        return NextResponse.json({error: 'Failed to suggest category'}, {status:500});
    }
}

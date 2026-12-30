export type SuggestionCategory = { id: string; name: string; type: string | null };
export type LearnedCategory = { merchant_name: string; category_id: string };
export type CategorySuggestion = { categoryId: string | null; categoryName: string | null; confidence: number; reasoning: string };
const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const key = (value: string) => normalize(value).replace(/ /g, '');
const noMatch = (reasoning: string): CategorySuggestion => ({categoryId:null, categoryName:null, confidence:0, reasoning});
const knownRules = [
    {merchant:/\b(grocery|groceries|supermarket|aldi|whole foods|trader joe s|safeway|wegmans|kroger)\b/, category:/^(groceries|grocery|grocery stores)$/},
    {merchant:/\b(gas station|fuel|shell|exxon|chevron|sunoco)\b/, category:/^(gas|fuel|gasoline|gas and fuel)$/},
    {merchant:/\b(restaurant|cafe|coffee shop|pizza|burger|diner|doordash|uber eats)\b/, category:/^(restaurants?|dining|eating out|food and dining)$/},
    {merchant:/\b(electric|water bill|natural gas|utility)\b/, category:/^(utilities|electricity|water|gas utility)$/},
    {merchant:/\b(netflix|spotify|hulu|subscription)\b/, category:/^(subscriptions?|streaming)$/},
    {merchant:/\b(payroll|salary|direct deposit wages)\b/, category:/^(salary|payroll|wages|employment income)$/},
];

/** Suggestions only; never writes transactions or calls an external service. Ambiguous results are left unassigned. */
export function suggestLocalCategory(name: string, amount: number, categories: SuggestionCategory[], mappings: LearnedCategory[] = []): CategorySuggestion {
    const description = normalize(name);
    if (!description || !Number.isFinite(amount) || amount === 0) return noMatch('Not enough information to suggest a category.');
    if (/\b(transfer|zelle|venmo|cash app|credit card payment|ach transfer)\b/.test(description)) return noMatch('Possible transfer; review before categorizing.');
    const type = amount < 0 ? 'expense' : 'income';
    const relevant = categories.filter(c => c.type === type || c.type === null);
    const result = (category: SuggestionCategory, confidence: number, reasoning: string): CategorySuggestion => ({categoryId:category.id, categoryName:category.name, confidence, reasoning});
    const learnedIds = new Set(mappings.filter(m => key(m.merchant_name) === key(name)).map(m => m.category_id));
    const learned = relevant.filter(c => learnedIds.has(c.id));
    if (learned.length === 1) return result(learned[0], 0.95, 'Matched your existing merchant category.');
    if (learned.length > 1) return noMatch('More than one learned category matches; please review.');
    const exact = relevant.filter(c => normalize(c.name) === description);
    if (exact.length === 1) return result(exact[0], 0.9, 'Matched the exact category name.');
    const ruleMatches = relevant.filter(c => knownRules.some(r => r.merchant.test(description) && r.category.test(normalize(c.name))));
    if (ruleMatches.length === 1) return result(ruleMatches[0], 0.75, 'Matched a local merchant rule; please confirm.');
    return noMatch('No unique matching category; please review.');
}

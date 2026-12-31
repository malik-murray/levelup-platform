// Resolve extensionless relative TypeScript imports for Node's native test runner.
export async function resolve(specifier, context, nextResolve) {
    const relative = specifier.startsWith('./') || specifier.startsWith('../');
    const hasExtension = /\.[a-zA-Z0-9]+$/.test(specifier);
    if (relative && !hasExtension) {
        for (const extension of ['.ts', '.tsx', '.js']) {
            try {
                return await nextResolve(specifier + extension, context);
            } catch {
                // Try the next TypeScript/JavaScript extension.
            }
        }
    }
    return nextResolve(specifier, context);
}

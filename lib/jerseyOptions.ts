// Shared by the public order form (client) and the server-side validation.
// Keep this file free of server-only imports.
export const JERSEY_STYLES = ["Crew Jersey", "Women's Cut", "1/4 Zip", "Hoodie", "Other"] as const;
export const JERSEY_COLORS = ["Black", "Orange/Black"] as const;
export const JERSEY_SIZES = ["Youth S", "Youth M", "Youth L", "XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL"] as const;
export const MAX_ITEMS = 10;
export const PAY_METHODS = ["Venmo", "PayPal", "Cash", "Card"] as const;
export const STARTING_PRICE = 45;

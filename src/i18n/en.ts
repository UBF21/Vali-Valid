/** Built-in English (`en`) error message dictionary — key is the validator's error code, value is a literal string or a function receiving the issue's `params`. Use `setLocale('en')`/`addLocale()` to register a custom one with this same shape. */
export const en: Record<string, string | ((...args: any[]) => string)> = {
    // String
    required: 'Required field.',
    minLength: ({ min }: { min: number }) => `The field must have at least ${min} characters.`,
    maxLength: ({ max }: { max: number }) => `The field cannot be more than ${max} characters.`,
    exactLength: ({ n }: { n: number }) => `The field must be exactly ${n} characters.`,
    email: 'Does not have email format.',
    url: 'Invalid url format.',
    alpha: 'Only supports letters.',
    alphaNumeric: 'Only supports letters and numbers.',
    lowerCase: 'Only supports lowercase letters.',
    upperCase: 'Only supports uppercase letters.',
    noWhitespace: 'The field must not contain spaces.',
    contains: ({ needle }: { needle: string }) => `The field must contain "${needle}".`,
    startsWith: ({ prefix }: { prefix: string }) => `The field must start with "${prefix}".`,
    endsWith: ({ suffix }: { suffix: string }) => `The field must end with "${suffix}".`,
    slug: 'Only lowercase letters, numbers, and hyphens are allowed.',
    passwordStrength: 'Password must include uppercase, lowercase, number, and special character.',
    hexColor: 'Invalid hex color format.',
    ipv4: 'Invalid IPv4 address.',
    uuid: ({ version }: { version?: number }) => (version ? `Invalid UUID v${version} format.` : 'Invalid UUID format.'),
    json: 'Invalid JSON format.',
    phone: 'Invalid phone number format.',
    creditCard: 'Invalid credit card number.',
    pattern: 'Does not comply with the required pattern.',
    // Numeric
    digitsOnly: 'The field can only contain digits.',
    numberRange: ({ min, max }: { min: number; max: number }) => `The value must be between ${min} and ${max}.`,
    numberPositive: 'Only positive numbers are allowed.',
    numberNegative: 'Only negative numbers are allowed.',
    integer: 'The field must be an integer.',
    multipleOf: ({ n }: { n: number }) => `The value must be a multiple of ${n}.`,
    // Date
    dateFormat: ({ format }: { format: string }) => `The date format is invalid. The expected format is (${format}).`,
    minDate: ({ min }: { min: string | Date }) => `The date must be on or after ${min}.`,
    maxDate: ({ max }: { max: string | Date }) => `The date must be on or before ${max}.`,
    futureDate: 'The date must be in the future.',
    pastDate: 'The date must be in the past.',
    // File
    fileType: 'File type not allowed.',
    fileSize: 'The file size exceeds the allowed limit.',
    fileDimensions: ({ width, height }: { width: number; height: number }) => `The file dimensions must be ${width}x${height}.`,
    imageAspectRatio: ({ width, height }: { width: number; height: number }) => `The image aspect ratio must be ${width}:${height}.`,
    imageMinDimensions: ({ width, height }: { width?: number; height?: number }) => {
        const parts: string[] = [];
        if (width !== undefined) parts.push(`width >= ${width}px`);
        if (height !== undefined) parts.push(`height >= ${height}px`);
        return `The image dimensions must be at least ${parts.join(' and ')}.`;
    },
    imageMaxDimensions: ({ width, height }: { width?: number; height?: number }) => {
        const parts: string[] = [];
        if (width !== undefined) parts.push(`width <= ${width}px`);
        if (height !== undefined) parts.push(`height <= ${height}px`);
        return `The image dimensions must be at most ${parts.join(' and ')}.`;
    },
    // Cross-field
    matchField: 'Fields do not match.',
    requiredIf: 'This field is required.',
    // Async
    asyncPattern: 'Validation failed.',
    // --- New v2.1 ---
    // Numeric
    greaterThan: ({ n }: { n: number }) => `The value must be greater than ${n}.`,
    lessThan: ({ n }: { n: number }) => `The value must be less than ${n}.`,
    precision: ({ n }: { n: number }) => `The value must have at most ${n} decimal places.`,
    // Date
    dateAfter: ({ ref }: { ref: string | Date }) => `The date must be after ${ref}.`,
    dateBefore: ({ ref }: { ref: string | Date }) => `The date must be before ${ref}.`,
    minAge: ({ years }: { years: number }) => `You must be at least ${years} years old.`,
    maxAge: ({ years }: { years: number }) => `You must be at most ${years} years old.`,
    dateBetween: ({ from, to }: { from: string | Date; to: string | Date }) => `The date must be between ${from} and ${to}.`,
    isWeekday: 'The date must fall on a weekday (Monday-Friday).',
    isWeekend: 'The date must fall on a weekend (Saturday or Sunday).',
    withinNext: ({ ms }: { ms: number }) => `The date must be within the next ${ms} ms.`,
    withinLast: ({ ms }: { ms: number }) => `The date must be within the last ${ms} ms.`,
    isToday: 'The date must be today.',
    // Enum / set
    oneOf: ({ options }: { options: any[] }) => `The value must be one of: ${options.join(', ')}.`,
    // Cross-field
    notMatchField: 'Fields must not match.',
    requiredUnless: 'This field is required.',
    // Array
    arrayMinLength: ({ n }: { n: number }) => `The array must have at least ${n} elements.`,
    arrayMaxLength: ({ n }: { n: number }) => `The array must have at most ${n} elements.`,
    arrayUnique: 'The array must not contain duplicate values.',
    arrayContains: ({ needle }: { needle: unknown }) => `The array must contain "${needle}".`,
    // Format
    time: 'Invalid time format.',
    noHTML: 'HTML tags are not allowed.',
    // Finance / geo / other
    iban: 'Invalid IBAN.',
    postalCode: ({ country }: { country: string }) => `Invalid postal code for ${country}.`,
    latitude: 'The value must be a valid latitude (-90 to 90).',
    longitude: 'The value must be a valid longitude (-180 to 180).',
    semVer: 'Invalid semantic version (expected X.Y.Z).',
    base64: 'Invalid Base64 string.',
    // v3 — new validators
    notOneOf: (values: any[]) => `The value must not be one of: ${values.join(', ')}.`,
    ipv6: 'Invalid IPv6 address.',
    macAddress: 'Invalid MAC address.',
    dataURI: 'Invalid Data URI.',
    mimeType: ({ allowed }: { allowed: string[] }) => `File MIME type not allowed (expected one of: ${allowed.join(', ')}).`,
    dateRange: 'Start date must be before or equal to end date.',
    arrayItems: 'One or more array items are invalid.',
    // v4 — new validators
    alphaDash: 'Only letters, numbers, underscores, and hyphens are allowed.',
    notEmpty: 'The field must not be blank or contain only spaces.',
    jwt: 'Invalid JWT format.',
    finite: 'The value must be a finite number.',
    port: 'The value must be a valid port number (0–65535).',
    greaterThanOrEqual: ({ n }: { n: number }) => `Value must be ≥ ${n}.`,
    lessThanOrEqual: ({ n }: { n: number }) => `Value must be ≤ ${n}.`,
    dateAfterField: ({ field }: { field: string }) => `Date must be after "${field}".`,
    dateBeforeField: ({ field }: { field: string }) => `Date must be before "${field}".`,
    arrayExactLength: ({ n }: { n: number }) => `Array must have exactly ${n} items.`,
    // Synthetic rules
    or: 'At least one of the conditions must be met.',
    not: 'Value must not satisfy this condition.',
    if: 'Conditional validation failed.',
    // Structural / type-mismatch errors
    invalid_type: ({ expected, received }: { expected: string; received: string }) => `Expected ${expected}, received ${received}.`,
    union: 'No variant matched the provided value.',
    invalid_discriminator: ({ key, options }: { key: string; options: string[] }) => `Unknown "${key}" value, expected one of: ${options.join(', ')}.`,
    literal: ({ expected }: { expected: unknown }) => `Expected literal value ${JSON.stringify(expected)}.`,
    enum: ({ options }: { options: string[] }) => `Expected one of: ${options.join(', ')}.`,
    nativeEnum: ({ options }: { options?: Array<string | number> } = {}) => (options && options.length ? `Expected one of: ${options.join(', ')}.` : 'Expected a valid enum value.'),
    unrecognizedKeys: ({ keys }: { keys: string[] }) => `Unrecognized key(s): ${keys.join(', ')}.`,
    // File
    fileMaxSize: ({ bytes }: { bytes: number }) => `File size must not exceed ${bytes} bytes.`,
    fileMinSize: ({ bytes }: { bytes: number }) => `File size must be at least ${bytes} bytes.`,
    unknownImageFormat: 'Could not determine the image format or dimensions.',
};

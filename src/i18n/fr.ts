/** Built-in French (`fr`) error message dictionary — key is the validator's error code, value is a literal string or a function receiving the issue's `params`. Use `setLocale('fr')`/`addLocale()` to register a custom one with this same shape. */
export const fr: Record<string, string | ((...args: any[]) => string)> = {
    // String
    required: 'Ce champ est obligatoire.',
    minLength: ({ min }: { min: number }) => `Minimum ${min} caractères.`,
    maxLength: ({ max }: { max: number }) => `Maximum ${max} caractères.`,
    exactLength: ({ n }: { n: number }) => `Doit contenir exactement ${n} caractères.`,
    email: 'Adresse e-mail invalide.',
    url: 'URL invalide.',
    alpha: 'Seules les lettres sont autorisées.',
    alphaNumeric: 'Seules les lettres et les chiffres sont autorisés.',
    lowerCase: 'Seules les lettres minuscules sont autorisées.',
    upperCase: 'Seules les lettres majuscules sont autorisées.',
    noWhitespace: 'Les espaces ne sont pas autorisés.',
    contains: ({ needle }: { needle: string }) => `Doit contenir "${needle}".`,
    startsWith: ({ prefix }: { prefix: string }) => `Doit commencer par "${prefix}".`,
    endsWith: ({ suffix }: { suffix: string }) => `Doit se terminer par "${suffix}".`,
    slug: 'Format de slug invalide.',
    passwordStrength: 'Le mot de passe doit contenir au moins 8 caractères, une majuscule, une minuscule, un chiffre et un caractère spécial.',
    hexColor: 'Couleur hexadécimale invalide.',
    ipv4: 'Adresse IPv4 invalide.',
    uuid: ({ version }: { version?: number }) => (version ? `Format UUID v${version} invalide.` : 'UUID invalide.'),
    json: 'JSON invalide.',
    phone: 'Numéro de téléphone invalide.',
    creditCard: 'Numéro de carte de crédit invalide.',
    pattern: 'Format invalide.',
    // Numeric
    digitsOnly: 'Seuls les chiffres sont autorisés.',
    numberRange: ({ min, max }: { min: number; max: number }) => `La valeur doit être comprise entre ${min} et ${max}.`,
    numberPositive: 'La valeur doit être positive.',
    numberNegative: 'La valeur doit être négative.',
    integer: 'La valeur doit être un nombre entier.',
    multipleOf: ({ n }: { n: number }) => `La valeur doit être un multiple de ${n}.`,
    // Date
    dateFormat: ({ format }: { format: string }) => `Format de date invalide. Utilisez (${format}).`,
    minDate: ({ min }: { min: string | Date }) => `La date doit être le ${min} ou une date ultérieure.`,
    maxDate: ({ max }: { max: string | Date }) => `La date doit être le ${max} ou une date antérieure.`,
    futureDate: 'La date doit être dans le futur.',
    pastDate: 'La date doit être dans le passé.',
    // File
    fileType: 'Type de fichier non autorisé.',
    fileSize: 'Le fichier dépasse la taille maximale autorisée.',
    fileDimensions: ({ width, height }: { width: number; height: number }) => `Les dimensions doivent être exactement ${width}x${height} pixels.`,
    imageAspectRatio: ({ width, height }: { width: number; height: number }) => `Le ratio de l'image doit être ${width}:${height}.`,
    imageMinDimensions: ({ width, height }: { width?: number; height?: number }) => {
        const parts: string[] = [];
        if (width !== undefined) parts.push(`largeur >= ${width}px`);
        if (height !== undefined) parts.push(`hauteur >= ${height}px`);
        return parts.length > 0
            ? `L'image doit avoir au moins ${parts.join(' et ')}.`
            : "Les dimensions de l'image sont trop petites.";
    },
    imageMaxDimensions: ({ width, height }: { width?: number; height?: number }) => {
        const parts: string[] = [];
        if (width !== undefined) parts.push(`largeur <= ${width}px`);
        if (height !== undefined) parts.push(`hauteur <= ${height}px`);
        return parts.length > 0
            ? `L'image ne doit pas dépasser ${parts.join(' et ')}.`
            : "Les dimensions de l'image sont trop grandes.";
    },
    // Cross-field
    matchField: 'Les valeurs ne correspondent pas.',
    requiredIf: 'Ce champ est obligatoire.',
    // Async
    asyncPattern: 'La validation a échoué.',
    // Numeric v2.1
    greaterThan: ({ n }: { n: number }) => `La valeur doit être supérieure à ${n}.`,
    lessThan: ({ n }: { n: number }) => `La valeur doit être inférieure à ${n}.`,
    precision: ({ n }: { n: number }) => `La valeur ne peut pas avoir plus de ${n} décimales.`,
    // Date v2.1
    dateAfter: ({ ref }: { ref: string | Date }) => `La date doit être postérieure à ${ref}.`,
    dateBefore: ({ ref }: { ref: string | Date }) => `La date doit être antérieure à ${ref}.`,
    minAge: ({ years }: { years: number }) => `Vous devez avoir au moins ${years} ans.`,
    maxAge: ({ years }: { years: number }) => `Vous devez avoir au maximum ${years} ans.`,
    dateBetween: ({ from, to }: { from: string | Date; to: string | Date }) => `La date doit être comprise entre ${from} et ${to}.`,
    isWeekday: 'La date doit correspondre à un jour de semaine (lundi à vendredi).',
    isWeekend: 'La date doit correspondre à un week-end (samedi ou dimanche).',
    withinNext: ({ ms }: { ms: number }) => `La date doit être dans les ${ms} ms à venir.`,
    withinLast: ({ ms }: { ms: number }) => `La date doit être dans les ${ms} ms précédentes.`,
    isToday: "La date doit être aujourd'hui.",
    // Enum / set
    oneOf: ({ options }: { options: any[] }) => `La valeur doit être l'une des suivantes : ${options.join(', ')}.`,
    // Cross-field v2.1
    notMatchField: 'Les valeurs ne doivent pas correspondre.',
    requiredUnless: 'Ce champ est obligatoire.',
    // Array
    arrayMinLength: ({ n }: { n: number }) => `Sélectionnez au moins ${n} éléments.`,
    arrayMaxLength: ({ n }: { n: number }) => `Sélectionnez au maximum ${n} éléments.`,
    arrayUnique: 'Tous les éléments doivent être uniques.',
    arrayContains: ({ needle }: { needle: unknown }) => `Le tableau doit contenir "${needle}".`,
    // Format
    time: 'Format d\'heure invalide.',
    noHTML: 'Les balises HTML ne sont pas autorisées.',
    // Finance / geo / other
    iban: 'IBAN invalide.',
    postalCode: ({ country }: { country: string }) => `Code postal invalide pour ${country}.`,
    latitude: 'La latitude doit être comprise entre -90 et 90.',
    longitude: 'La longitude doit être comprise entre -180 et 180.',
    semVer: 'Version sémantique invalide (format attendu : X.Y.Z ou X.Y.Z-pre+build).',
    base64: 'Encodage Base64 invalide.',
    // v3.0
    notOneOf: (values: any[]) => `La valeur ne doit pas être l'une de : ${values.join(', ')}.`,
    ipv6: 'Adresse IPv6 invalide.',
    macAddress: 'Format d\'adresse MAC invalide.',
    dataURI: 'Format Data URI invalide.',
    mimeType: ({ allowed }: { allowed: string[] }) => `Type de fichier non autorisé (attendu l'un de : ${allowed.join(', ')}).`,
    arrayItems: 'Un ou plusieurs éléments ont échoué la validation.',
    dateRange: 'La date de début doit être antérieure à la date de fin.',
    // v4 — nouveaux validateurs
    alphaDash: 'Seules les lettres, chiffres, tirets bas et tirets sont autorisés.',
    notEmpty: 'Le champ ne doit pas être vide ou contenir uniquement des espaces.',
    jwt: 'Format JWT invalide.',
    finite: 'La valeur doit être un nombre fini.',
    port: 'La valeur doit être un numéro de port valide (0–65535).',
    greaterThanOrEqual: ({ n }: { n: number }) => `La valeur doit être ≥ ${n}.`,
    lessThanOrEqual: ({ n }: { n: number }) => `La valeur doit être ≤ ${n}.`,
    dateAfterField: ({ field }: { field: string }) => `La date doit être après "${field}".`,
    dateBeforeField: ({ field }: { field: string }) => `La date doit être avant "${field}".`,
    arrayExactLength: ({ n }: { n: number }) => `Le tableau doit contenir exactement ${n} éléments.`,
    // Règles synthétiques
    or: 'Au moins une des conditions doit être remplie.',
    not: 'La valeur ne doit pas satisfaire cette condition.',
    if: 'La validation conditionnelle a échoué.',
    // Erreurs structurelles / de type
    invalid_type: ({ expected, received }: { expected: string; received: string }) => `Attendu ${expected}, reçu ${received}.`,
    union: 'Aucune variante ne correspond à la valeur fournie.',
    invalid_discriminator: ({ key, options }: { key: string; options: string[] }) => `Valeur de "${key}" inconnue, attendu l'un de : ${options.join(', ')}.`,
    literal: ({ expected }: { expected: unknown }) => `Valeur littérale attendue ${JSON.stringify(expected)}.`,
    enum: ({ options }: { options: string[] }) => `Attendu l'un de : ${options.join(', ')}.`,
    nativeEnum: ({ options }: { options?: Array<string | number> } = {}) => (options && options.length ? `Attendu l'un de : ${options.join(', ')}.` : "Une valeur d'énumération valide était attendue."),
    unrecognizedKeys: ({ keys }: { keys: string[] }) => `Clé(s) non reconnue(s) : ${keys.join(', ')}.`,
    // File
    fileMaxSize: ({ bytes }: { bytes: number }) => `La taille du fichier ne doit pas dépasser ${bytes} octets.`,
    fileMinSize: ({ bytes }: { bytes: number }) => `La taille du fichier doit être d'au moins ${bytes} octets.`,
    unknownImageFormat: "Impossible de déterminer le format ou les dimensions de l'image.",
};

/** Built-in German (`de`) error message dictionary — key is the validator's error code, value is a literal string or a function receiving the issue's `params`. Use `setLocale('de')`/`addLocale()` to register a custom one with this same shape. */
export const de: Record<string, string | ((...args: any[]) => string)> = {
    // String
    required: 'Dieses Feld ist erforderlich.',
    minLength: ({ min }: { min: number }) => `Mindestens ${min} Zeichen.`,
    maxLength: ({ max }: { max: number }) => `Maximal ${max} Zeichen.`,
    exactLength: ({ n }: { n: number }) => `Muss genau ${n} Zeichen enthalten.`,
    email: 'Ungültige E-Mail-Adresse.',
    url: 'Ungültige URL.',
    alpha: 'Nur Buchstaben sind erlaubt.',
    alphaNumeric: 'Nur Buchstaben und Zahlen sind erlaubt.',
    lowerCase: 'Nur Kleinbuchstaben sind erlaubt.',
    upperCase: 'Nur Großbuchstaben sind erlaubt.',
    noWhitespace: 'Leerzeichen sind nicht erlaubt.',
    contains: ({ needle }: { needle: string }) => `Muss "${needle}" enthalten.`,
    startsWith: ({ prefix }: { prefix: string }) => `Muss mit "${prefix}" beginnen.`,
    endsWith: ({ suffix }: { suffix: string }) => `Muss mit "${suffix}" enden.`,
    slug: 'Ungültiges Slug-Format.',
    passwordStrength: 'Das Passwort muss mindestens 8 Zeichen, einen Großbuchstaben, einen Kleinbuchstaben, eine Zahl und ein Sonderzeichen enthalten.',
    hexColor: 'Ungültige Hexadezimalfarbe.',
    ipv4: 'Ungültige IPv4-Adresse.',
    uuid: ({ version }: { version?: number }) => (version ? `Ungültiges UUID-v${version}-Format.` : 'Ungültige UUID.'),
    json: 'Ungültiges JSON.',
    phone: 'Ungültige Telefonnummer.',
    creditCard: 'Ungültige Kreditkartennummer.',
    pattern: 'Ungültiges Format.',
    // Numeric
    digitsOnly: 'Nur Ziffern sind erlaubt.',
    numberRange: ({ min, max }: { min: number; max: number }) => `Der Wert muss zwischen ${min} und ${max} liegen.`,
    numberPositive: 'Der Wert muss positiv sein.',
    numberNegative: 'Der Wert muss negativ sein.',
    integer: 'Der Wert muss eine ganze Zahl sein.',
    multipleOf: ({ n }: { n: number }) => `Der Wert muss ein Vielfaches von ${n} sein.`,
    // Date
    dateFormat: ({ format }: { format: string }) => `Ungültiges Datumsformat. Verwenden Sie (${format}).`,
    minDate: ({ min }: { min: string | Date }) => `Das Datum muss ${min} oder später sein.`,
    maxDate: ({ max }: { max: string | Date }) => `Das Datum muss ${max} oder früher sein.`,
    futureDate: 'Das Datum muss in der Zukunft liegen.',
    pastDate: 'Das Datum muss in der Vergangenheit liegen.',
    // File
    fileType: 'Dateityp nicht erlaubt.',
    fileSize: 'Die Datei überschreitet die maximal erlaubte Größe.',
    fileDimensions: ({ width, height }: { width: number; height: number }) => `Die Abmessungen müssen genau ${width}x${height} Pixel betragen.`,
    imageAspectRatio: ({ width, height }: { width: number; height: number }) => `Das Seitenverhältnis des Bildes muss ${width}:${height} sein.`,
    imageMinDimensions: ({ width, height }: { width?: number; height?: number }) => {
        const parts: string[] = [];
        if (width !== undefined) parts.push(`Breite >= ${width}px`);
        if (height !== undefined) parts.push(`Höhe >= ${height}px`);
        return parts.length > 0
            ? `Das Bild muss mindestens ${parts.join(' und ')} haben.`
            : 'Die Bildabmessungen sind zu klein.';
    },
    imageMaxDimensions: ({ width, height }: { width?: number; height?: number }) => {
        const parts: string[] = [];
        if (width !== undefined) parts.push(`Breite <= ${width}px`);
        if (height !== undefined) parts.push(`Höhe <= ${height}px`);
        return parts.length > 0
            ? `Das Bild darf nicht mehr als ${parts.join(' und ')} haben.`
            : 'Die Bildabmessungen sind zu groß.';
    },
    // Cross-field
    matchField: 'Die Werte stimmen nicht überein.',
    requiredIf: 'Dieses Feld ist erforderlich.',
    // Async
    asyncPattern: 'Validierung fehlgeschlagen.',
    // Numeric v2.1
    greaterThan: ({ n }: { n: number }) => `Der Wert muss größer als ${n} sein.`,
    lessThan: ({ n }: { n: number }) => `Der Wert muss kleiner als ${n} sein.`,
    precision: ({ n }: { n: number }) => `Der Wert darf höchstens ${n} Dezimalstellen haben.`,
    // Date v2.1
    dateAfter: ({ ref }: { ref: string | Date }) => `Das Datum muss nach ${ref} liegen.`,
    dateBefore: ({ ref }: { ref: string | Date }) => `Das Datum muss vor ${ref} liegen.`,
    minAge: ({ years }: { years: number }) => `Sie müssen mindestens ${years} Jahre alt sein.`,
    maxAge: ({ years }: { years: number }) => `Sie dürfen höchstens ${years} Jahre alt sein.`,
    dateBetween: ({ from, to }: { from: string | Date; to: string | Date }) => `Das Datum muss zwischen ${from} und ${to} liegen.`,
    isWeekday: 'Das Datum muss auf einen Werktag fallen (Montag bis Freitag).',
    isWeekend: 'Das Datum muss auf ein Wochenende fallen (Samstag oder Sonntag).',
    withinNext: ({ ms }: { ms: number }) => `Das Datum muss innerhalb der nächsten ${ms} ms liegen.`,
    withinLast: ({ ms }: { ms: number }) => `Das Datum muss innerhalb der letzten ${ms} ms liegen.`,
    isToday: 'Das Datum muss heute sein.',
    // Enum / set
    oneOf: ({ options }: { options: any[] }) => `Der Wert muss einer der folgenden sein: ${options.join(', ')}.`,
    // Cross-field v2.1
    notMatchField: 'Die Werte dürfen nicht übereinstimmen.',
    requiredUnless: 'Dieses Feld ist erforderlich.',
    // Array
    arrayMinLength: ({ n }: { n: number }) => `Wählen Sie mindestens ${n} Elemente aus.`,
    arrayMaxLength: ({ n }: { n: number }) => `Wählen Sie höchstens ${n} Elemente aus.`,
    arrayUnique: 'Alle Elemente müssen eindeutig sein.',
    arrayContains: ({ needle }: { needle: unknown }) => `Das Array muss "${needle}" enthalten.`,
    // Format
    time: 'Ungültiges Zeitformat.',
    noHTML: 'HTML-Tags sind nicht erlaubt.',
    // Finance / geo / other
    iban: 'Ungültige IBAN.',
    postalCode: ({ country }: { country: string }) => `Ungültige Postleitzahl für ${country}.`,
    latitude: 'Der Breitengrad muss zwischen -90 und 90 liegen.',
    longitude: 'Der Längengrad muss zwischen -180 und 180 liegen.',
    semVer: 'Ungültige semantische Version (erwartet: X.Y.Z oder X.Y.Z-pre+build).',
    base64: 'Ungültige Base64-Kodierung.',
    // v3.0
    notOneOf: (values: any[]) => `Der Wert darf keiner der folgenden sein: ${values.join(', ')}.`,
    ipv6: 'Ungültige IPv6-Adresse.',
    macAddress: 'Ungültiges MAC-Adressformat.',
    dataURI: 'Ungültiges Data URI-Format.',
    mimeType: ({ allowed }: { allowed: string[] }) => `Dateityp nicht erlaubt (erwartet einen von: ${allowed.join(', ')}).`,
    arrayItems: 'Ein oder mehrere Elemente haben die Validierung nicht bestanden.',
    dateRange: 'Das Startdatum muss vor dem Enddatum liegen.',
    // v4 — neue Validatoren
    alphaDash: 'Nur Buchstaben, Zahlen, Unterstriche und Bindestriche sind erlaubt.',
    notEmpty: 'Das Feld darf nicht leer sein oder nur Leerzeichen enthalten.',
    jwt: 'Ungültiges JWT-Format.',
    finite: 'Der Wert muss eine endliche Zahl sein.',
    port: 'Der Wert muss eine gültige Portnummer sein (0–65535).',
    greaterThanOrEqual: ({ n }: { n: number }) => `Der Wert muss ≥ ${n} sein.`,
    lessThanOrEqual: ({ n }: { n: number }) => `Der Wert muss ≤ ${n} sein.`,
    dateAfterField: ({ field }: { field: string }) => `Datum muss nach "${field}" liegen.`,
    dateBeforeField: ({ field }: { field: string }) => `Datum muss vor "${field}" liegen.`,
    arrayExactLength: ({ n }: { n: number }) => `Das Array muss genau ${n} Elemente enthalten.`,
    // Synthetische Regeln
    or: 'Mindestens eine der Bedingungen muss erfüllt sein.',
    not: 'Der Wert darf diese Bedingung nicht erfüllen.',
    if: 'Die bedingte Validierung ist fehlgeschlagen.',
    // Strukturelle / Typ-Fehler
    invalid_type: ({ expected, received }: { expected: string; received: string }) => `Erwartet ${expected}, erhalten ${received}.`,
    union: 'Keine Variante entspricht dem angegebenen Wert.',
    invalid_discriminator: ({ key, options }: { key: string; options: string[] }) => `Unbekannter Wert für "${key}", erwartet einen von: ${options.join(', ')}.`,
    literal: ({ expected }: { expected: unknown }) => `Erwarteter Literalwert ${JSON.stringify(expected)}.`,
    enum: ({ options }: { options: string[] }) => `Erwartet einen von: ${options.join(', ')}.`,
    nativeEnum: ({ options }: { options?: Array<string | number> } = {}) => (options && options.length ? `Erwartet einen von: ${options.join(', ')}.` : 'Ein gültiger Enum-Wert wurde erwartet.'),
    unrecognizedKeys: ({ keys }: { keys: string[] }) => `Unbekannte(r) Schlüssel: ${keys.join(', ')}.`,
    // File
    fileMaxSize: ({ bytes }: { bytes: number }) => `Die Dateigröße darf ${bytes} Bytes nicht überschreiten.`,
    fileMinSize: ({ bytes }: { bytes: number }) => `Die Dateigröße muss mindestens ${bytes} Bytes betragen.`,
    unknownImageFormat: 'Das Bildformat oder die Abmessungen konnten nicht bestimmt werden.',
};

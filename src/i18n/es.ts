/** Built-in Spanish (`es`) error message dictionary — key is the validator's error code, value is a literal string or a function receiving the issue's `params`. Use `setLocale('es')`/`addLocale()` to register a custom one with this same shape. */
export const es: Record<string, string | ((...args: any[]) => string)> = {
    // String
    required: 'Campo obligatorio.',
    minLength: ({ min }: { min: number }) => `El campo debe tener al menos ${min} caracteres.`,
    maxLength: ({ max }: { max: number }) => `El campo no puede tener más de ${max} caracteres.`,
    exactLength: ({ n }: { n: number }) => `El campo debe tener exactamente ${n} caracteres.`,
    email: 'El formato de correo electrónico no es válido.',
    url: 'El formato de URL no es válido.',
    alpha: 'Solo se permiten letras.',
    alphaNumeric: 'Solo se permiten letras y números.',
    lowerCase: 'Solo se permiten letras minúsculas.',
    upperCase: 'Solo se permiten letras mayúsculas.',
    noWhitespace: 'El campo no debe contener espacios.',
    contains: ({ needle }: { needle: string }) => `El campo debe contener "${needle}".`,
    startsWith: ({ prefix }: { prefix: string }) => `El campo debe comenzar con "${prefix}".`,
    endsWith: ({ suffix }: { suffix: string }) => `El campo debe terminar con "${suffix}".`,
    slug: 'Solo se permiten letras minúsculas, números y guiones.',
    passwordStrength: 'La contraseña debe incluir mayúsculas, minúsculas, un número y un carácter especial.',
    hexColor: 'Formato de color hexadecimal no válido.',
    ipv4: 'Dirección IPv4 no válida.',
    uuid: ({ version }: { version?: number }) => (version ? `Formato UUID v${version} no válido.` : 'Formato UUID no válido.'),
    json: 'Formato JSON no válido.',
    phone: 'Formato de número de teléfono no válido.',
    creditCard: 'Número de tarjeta de crédito no válido.',
    pattern: 'No cumple con el patrón requerido.',
    // Numeric
    digitsOnly: 'El campo solo puede contener dígitos.',
    numberRange: ({ min, max }: { min: number; max: number }) => `El valor debe estar entre ${min} y ${max}.`,
    numberPositive: 'Solo se permiten números positivos.',
    numberNegative: 'Solo se permiten números negativos.',
    integer: 'El campo debe ser un número entero.',
    multipleOf: ({ n }: { n: number }) => `El valor debe ser múltiplo de ${n}.`,
    // Date
    dateFormat: ({ format }: { format: string }) => `El formato de fecha no es válido. El formato esperado es (${format}).`,
    minDate: ({ min }: { min: string | Date }) => `La fecha debe ser el ${min} o posterior.`,
    maxDate: ({ max }: { max: string | Date }) => `La fecha debe ser el ${max} o anterior.`,
    futureDate: 'La fecha debe ser en el futuro.',
    pastDate: 'La fecha debe ser en el pasado.',
    // File
    fileType: 'Tipo de archivo no permitido.',
    fileSize: 'El tamaño del archivo supera el límite permitido.',
    fileDimensions: ({ width, height }: { width: number; height: number }) => `Las dimensiones del archivo deben ser ${width}x${height}.`,
    imageAspectRatio: ({ width, height }: { width: number; height: number }) => `La relación de aspecto de la imagen debe ser ${width}:${height}.`,
    imageMinDimensions: ({ width, height }: { width?: number; height?: number }) => {
        const parts: string[] = [];
        if (width !== undefined) parts.push(`ancho >= ${width}px`);
        if (height !== undefined) parts.push(`alto >= ${height}px`);
        return `Las dimensiones de la imagen deben ser al menos ${parts.join(' y ')}.`;
    },
    imageMaxDimensions: ({ width, height }: { width?: number; height?: number }) => {
        const parts: string[] = [];
        if (width !== undefined) parts.push(`ancho <= ${width}px`);
        if (height !== undefined) parts.push(`alto <= ${height}px`);
        return `Las dimensiones de la imagen no deben superar ${parts.join(' y ')}.`;
    },
    // Cross-field
    matchField: 'Los campos no coinciden.',
    requiredIf: 'Este campo es obligatorio.',
    // Async
    asyncPattern: 'La validación falló.',
    // --- Nuevos v2.1 ---
    // Numeric
    greaterThan: ({ n }: { n: number }) => `El valor debe ser mayor que ${n}.`,
    lessThan: ({ n }: { n: number }) => `El valor debe ser menor que ${n}.`,
    precision: ({ n }: { n: number }) => `El valor no puede tener más de ${n} decimales.`,
    // Date
    dateAfter: ({ ref }: { ref: string | Date }) => `La fecha debe ser posterior a ${ref}.`,
    dateBefore: ({ ref }: { ref: string | Date }) => `La fecha debe ser anterior a ${ref}.`,
    minAge: ({ years }: { years: number }) => `Debes tener al menos ${years} años.`,
    maxAge: ({ years }: { years: number }) => `Debes tener como máximo ${years} años.`,
    dateBetween: ({ from, to }: { from: string | Date; to: string | Date }) => `La fecha debe estar entre ${from} y ${to}.`,
    isWeekday: 'La fecha debe caer en un día de semana (lunes a viernes).',
    isWeekend: 'La fecha debe caer en fin de semana (sábado o domingo).',
    withinNext: ({ ms }: { ms: number }) => `La fecha debe estar dentro de los próximos ${ms} ms.`,
    withinLast: ({ ms }: { ms: number }) => `La fecha debe estar dentro de los últimos ${ms} ms.`,
    isToday: 'La fecha debe ser hoy.',
    // Enum / set
    oneOf: ({ options }: { options: any[] }) => `El valor debe ser uno de: ${options.join(', ')}.`,
    // Cross-field
    notMatchField: 'Los campos no deben coincidir.',
    requiredUnless: 'Este campo es obligatorio.',
    // Array
    arrayMinLength: ({ n }: { n: number }) => `El array debe tener al menos ${n} elementos.`,
    arrayMaxLength: ({ n }: { n: number }) => `El array no puede tener más de ${n} elementos.`,
    arrayUnique: 'El array no debe contener valores duplicados.',
    arrayContains: ({ needle }: { needle: unknown }) => `El array debe contener "${needle}".`,
    // Format
    time: 'Formato de hora no válido.',
    noHTML: 'No se permiten etiquetas HTML.',
    // Finance / geo / other
    iban: 'IBAN no válido.',
    postalCode: ({ country }: { country: string }) => `Código postal no válido para ${country}.`,
    latitude: 'El valor debe ser una latitud válida (-90 a 90).',
    longitude: 'El valor debe ser una longitud válida (-180 a 180).',
    semVer: 'Versión semántica no válida (se esperaba X.Y.Z).',
    base64: 'Cadena Base64 no válida.',
    // v3 — nuevos validadores
    notOneOf: (values: any[]) => `El valor no debe ser ninguno de: ${values.join(', ')}.`,
    ipv6: 'Dirección IPv6 no válida.',
    macAddress: 'Formato de dirección MAC no válido.',
    dataURI: 'Formato Data URI no válido.',
    mimeType: ({ allowed }: { allowed: string[] }) => `Tipo de archivo no permitido (se esperaba uno de: ${allowed.join(', ')}).`,
    dateRange: 'La fecha de inicio debe ser anterior o igual a la fecha de fin.',
    arrayItems: 'Uno o más elementos del array no son válidos.',
    // v4 — nuevos validadores
    alphaDash: 'Solo se permiten letras, números, guiones bajos y guiones.',
    notEmpty: 'El campo no puede estar en blanco ni contener solo espacios.',
    jwt: 'Formato JWT no válido.',
    finite: 'El valor debe ser un número finito.',
    port: 'El valor debe ser un número de puerto válido (0–65535).',
    greaterThanOrEqual: ({ n }: { n: number }) => `El valor debe ser ≥ ${n}.`,
    lessThanOrEqual: ({ n }: { n: number }) => `El valor debe ser ≤ ${n}.`,
    dateAfterField: ({ field }: { field: string }) => `La fecha debe ser posterior a "${field}".`,
    dateBeforeField: ({ field }: { field: string }) => `La fecha debe ser anterior a "${field}".`,
    arrayExactLength: ({ n }: { n: number }) => `El array debe tener exactamente ${n} elementos.`,
    // Reglas sintéticas
    or: 'Al menos una de las condiciones debe cumplirse.',
    not: 'El valor no debe satisfacer esta condición.',
    if: 'La validación condicional falló.',
    // Errores estructurales / de tipo
    invalid_type: ({ expected, received }: { expected: string; received: string }) => `Se esperaba ${expected}, se recibió ${received}.`,
    union: 'Ningún valor coincide con las variantes permitidas.',
    invalid_discriminator: ({ key, options }: { key: string; options: string[] }) => `Valor de "${key}" desconocido, se esperaba uno de: ${options.join(', ')}.`,
    literal: ({ expected }: { expected: unknown }) => `Se esperaba el valor literal ${JSON.stringify(expected)}.`,
    enum: ({ options }: { options: string[] }) => `Se esperaba uno de: ${options.join(', ')}.`,
    nativeEnum: ({ options }: { options?: Array<string | number> } = {}) => (options && options.length ? `Se esperaba uno de: ${options.join(', ')}.` : 'Se esperaba un valor de enumeración válido.'),
    unrecognizedKeys: ({ keys }: { keys: string[] }) => `Clave(s) no reconocida(s): ${keys.join(', ')}.`,
    // File
    fileMaxSize: ({ bytes }: { bytes: number }) => `El tamaño del archivo no debe superar los ${bytes} bytes.`,
    fileMinSize: ({ bytes }: { bytes: number }) => `El tamaño del archivo debe ser de al menos ${bytes} bytes.`,
    unknownImageFormat: 'No se pudo determinar el formato o las dimensiones de la imagen.',
};

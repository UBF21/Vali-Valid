/** Built-in Portuguese (`pt`) error message dictionary — key is the validator's error code, value is a literal string or a function receiving the issue's `params`. Use `setLocale('pt')`/`addLocale()` to register a custom one with this same shape. */
export const pt: Record<string, string | ((...args: any[]) => string)> = {
    // String
    required: 'Este campo é obrigatório.',
    minLength: ({ min }: { min: number }) => `Mínimo ${min} caracteres.`,
    maxLength: ({ max }: { max: number }) => `Máximo ${max} caracteres.`,
    exactLength: ({ n }: { n: number }) => `Deve ter exatamente ${n} caracteres.`,
    email: 'Endereço de e-mail inválido.',
    url: 'URL inválida.',
    alpha: 'Apenas letras são permitidas.',
    alphaNumeric: 'Apenas letras e números são permitidos.',
    lowerCase: 'Deve conter apenas letras minúsculas.',
    upperCase: 'Deve conter apenas letras maiúsculas.',
    noWhitespace: 'Não são permitidos espaços.',
    contains: ({ needle }: { needle: string }) => `Deve conter "${needle}".`,
    startsWith: ({ prefix }: { prefix: string }) => `Deve começar com "${prefix}".`,
    endsWith: ({ suffix }: { suffix: string }) => `Deve terminar com "${suffix}".`,
    slug: 'Formato de slug inválido.',
    passwordStrength: 'A senha deve ter pelo menos 8 caracteres, uma maiúscula, uma minúscula, um número e um caractere especial.',
    hexColor: 'Cor hexadecimal inválida.',
    ipv4: 'Endereço IPv4 inválido.',
    uuid: ({ version }: { version?: number }) => (version ? `Formato UUID v${version} inválido.` : 'UUID inválido.'),
    json: 'JSON inválido.',
    phone: 'Número de telefone inválido.',
    creditCard: 'Número de cartão de crédito inválido.',
    pattern: 'Formato inválido.',
    // Numeric
    digitsOnly: 'Apenas dígitos são permitidos.',
    numberRange: ({ min, max }: { min: number; max: number }) => `O valor deve estar entre ${min} e ${max}.`,
    numberPositive: 'O valor deve ser positivo.',
    numberNegative: 'O valor deve ser negativo.',
    integer: 'O valor deve ser um número inteiro.',
    multipleOf: ({ n }: { n: number }) => `O valor deve ser múltiplo de ${n}.`,
    // Date
    dateFormat: ({ format }: { format: string }) => `Formato de data inválido. Use (${format}).`,
    minDate: ({ min }: { min: string | Date }) => `A data deve ser ${min} ou posterior.`,
    maxDate: ({ max }: { max: string | Date }) => `A data deve ser ${max} ou anterior.`,
    futureDate: 'A data deve ser futura.',
    pastDate: 'A data deve ser passada.',
    // File
    fileType: 'Tipo de arquivo não permitido.',
    fileSize: 'O arquivo excede o tamanho máximo permitido.',
    fileDimensions: ({ width, height }: { width: number; height: number }) => `As dimensões devem ser exatamente ${width}x${height} pixels.`,
    imageAspectRatio: ({ width, height }: { width: number; height: number }) => `A proporção da imagem deve ser ${width}:${height}.`,
    imageMinDimensions: ({ width, height }: { width?: number; height?: number }) => {
        const parts: string[] = [];
        if (width !== undefined) parts.push(`largura >= ${width}px`);
        if (height !== undefined) parts.push(`altura >= ${height}px`);
        return parts.length > 0
            ? `A imagem deve ter pelo menos ${parts.join(' e ')}.`
            : 'As dimensões da imagem são muito pequenas.';
    },
    imageMaxDimensions: ({ width, height }: { width?: number; height?: number }) => {
        const parts: string[] = [];
        if (width !== undefined) parts.push(`largura <= ${width}px`);
        if (height !== undefined) parts.push(`altura <= ${height}px`);
        return parts.length > 0
            ? `A imagem não deve exceder ${parts.join(' e ')}.`
            : 'As dimensões da imagem são muito grandes.';
    },
    // Cross-field
    matchField: 'Os valores não coincidem.',
    requiredIf: 'Este campo é obrigatório.',
    // Async
    asyncPattern: 'A validação falhou.',
    // Numeric v2.1
    greaterThan: ({ n }: { n: number }) => `O valor deve ser maior que ${n}.`,
    lessThan: ({ n }: { n: number }) => `O valor deve ser menor que ${n}.`,
    precision: ({ n }: { n: number }) => `O valor deve ter no máximo ${n} casas decimais.`,
    // Date v2.1
    dateAfter: ({ ref }: { ref: string | Date }) => `A data deve ser posterior a ${ref}.`,
    dateBefore: ({ ref }: { ref: string | Date }) => `A data deve ser anterior a ${ref}.`,
    minAge: ({ years }: { years: number }) => `Você deve ter pelo menos ${years} anos.`,
    maxAge: ({ years }: { years: number }) => `Você deve ter no máximo ${years} anos.`,
    dateBetween: ({ from, to }: { from: string | Date; to: string | Date }) => `A data deve estar entre ${from} e ${to}.`,
    isWeekday: 'A data deve cair em um dia de semana (segunda a sexta).',
    isWeekend: 'A data deve cair em um fim de semana (sábado ou domingo).',
    withinNext: ({ ms }: { ms: number }) => `A data deve estar dentro dos próximos ${ms} ms.`,
    withinLast: ({ ms }: { ms: number }) => `A data deve estar dentro dos últimos ${ms} ms.`,
    isToday: 'A data deve ser hoje.',
    // Enum / set
    oneOf: ({ options }: { options: any[] }) => `O valor deve ser um dos seguintes: ${options.join(', ')}.`,
    // Cross-field v2.1
    notMatchField: 'Os valores não devem coincidir.',
    requiredUnless: 'Este campo é obrigatório.',
    // Array
    arrayMinLength: ({ n }: { n: number }) => `Selecione pelo menos ${n} itens.`,
    arrayMaxLength: ({ n }: { n: number }) => `Selecione no máximo ${n} itens.`,
    arrayUnique: 'Todos os itens devem ser únicos.',
    arrayContains: ({ needle }: { needle: unknown }) => `O array deve conter "${needle}".`,
    // Format
    time: 'Formato de hora inválido.',
    noHTML: 'Tags HTML não são permitidas.',
    // Finance / geo / other
    iban: 'IBAN inválido.',
    postalCode: ({ country }: { country: string }) => `Código postal inválido para ${country}.`,
    latitude: 'O valor deve ser uma latitude válida (-90 a 90).',
    longitude: 'O valor deve ser uma longitude válida (-180 a 180).',
    semVer: 'Versão semântica inválida (formato esperado: X.Y.Z ou X.Y.Z-pre+build).',
    base64: 'Codificação Base64 inválida.',
    // v3.0
    notOneOf: (values: any[]) => `O valor não deve ser nenhum dos seguintes: ${values.join(', ')}.`,
    ipv6: 'Endereço IPv6 inválido.',
    macAddress: 'Formato de endereço MAC inválido.',
    dataURI: 'Formato de Data URI inválido.',
    mimeType: ({ allowed }: { allowed: string[] }) => `Tipo de arquivo não permitido (esperado um de: ${allowed.join(', ')}).`,
    arrayItems: 'Um ou mais itens não passaram na validação.',
    dateRange: 'A data de início deve ser anterior à data de término.',
    // v4 — novos validadores
    alphaDash: 'Apenas letras, números, sublinhados e hífens são permitidos.',
    notEmpty: 'O campo não pode estar em branco ou conter apenas espaços.',
    jwt: 'Formato JWT inválido.',
    finite: 'O valor deve ser um número finito.',
    port: 'O valor deve ser um número de porta válido (0–65535).',
    greaterThanOrEqual: ({ n }: { n: number }) => `O valor deve ser ≥ ${n}.`,
    lessThanOrEqual: ({ n }: { n: number }) => `O valor deve ser ≤ ${n}.`,
    dateAfterField: ({ field }: { field: string }) => `A data deve ser posterior a "${field}".`,
    dateBeforeField: ({ field }: { field: string }) => `A data deve ser anterior a "${field}".`,
    arrayExactLength: ({ n }: { n: number }) => `O array deve ter exatamente ${n} elementos.`,
    // Regras sintéticas
    or: 'Pelo menos uma das condições deve ser atendida.',
    not: 'O valor não deve satisfazer esta condição.',
    if: 'A validação condicional falhou.',
    // Erros estruturais / de tipo
    invalid_type: ({ expected, received }: { expected: string; received: string }) => `Esperado ${expected}, recebido ${received}.`,
    union: 'Nenhuma variante corresponde ao valor fornecido.',
    invalid_discriminator: ({ key, options }: { key: string; options: string[] }) => `Valor de "${key}" desconhecido, esperado um de: ${options.join(', ')}.`,
    literal: ({ expected }: { expected: unknown }) => `Esperado o valor literal ${JSON.stringify(expected)}.`,
    enum: ({ options }: { options: string[] }) => `Esperado um de: ${options.join(', ')}.`,
    nativeEnum: ({ options }: { options?: Array<string | number> } = {}) => (options && options.length ? `Esperado um de: ${options.join(', ')}.` : 'Esperado um valor de enumeração válido.'),
    unrecognizedKeys: ({ keys }: { keys: string[] }) => `Chave(s) não reconhecida(s): ${keys.join(', ')}.`,
    // File
    fileMaxSize: ({ bytes }: { bytes: number }) => `O tamanho do arquivo não deve exceder ${bytes} bytes.`,
    fileMinSize: ({ bytes }: { bytes: number }) => `O tamanho do arquivo deve ser de pelo menos ${bytes} bytes.`,
    unknownImageFormat: 'Não foi possível determinar o formato ou as dimensões da imagem.',
};

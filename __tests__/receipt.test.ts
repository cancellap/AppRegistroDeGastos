import {
  findDates,
  findMoneyValues,
  looksRotated,
  normalizeReceiptText,
  parseReceipt,
  readingScore,
  type ReceiptLine,
} from '@/domain/receipt';

/**
 * Monta as linhas como o ML Kit devolve: cada item da lista é uma linha da notinha,
 * e cada texto dela é um pedaço lido separado (o primeiro à esquerda, os outros à
 * direita). Os textos vêm das notinhas reais do pedro (15/12/2026), com nomes,
 * endereços, cartões e códigos de autorização trocados.
 */
function receipt(rows: (string | string[])[], options: { rowGap?: number } = {}): ReceiptLine[] {
  const gap = options.rowGap ?? 40;
  return rows.flatMap((row, index) => {
    const pieces = Array.isArray(row) ? row : [row];
    const top = index * gap;
    return pieces.map((text, position) => {
      const left = position === 0 ? 10 : 400 + position * 10;
      return { text, left, top, right: left + text.length * 12, bottom: top + 24 };
    });
  });
}

const TODAY = '2026-12-15';

describe('findMoneyValues', () => {
  it('lê vírgula, ponto, milhar e R$, e ignora peso com 3 casas', () => {
    expect(findMoneyValues('R$ 32,90')).toEqual([3290]);
    expect(findMoneyValues('12.32')).toEqual([1232]);
    expect(findMoneyValues('R$ 1.234,56')).toEqual([123456]);
    expect(findMoneyValues('0,695KG 11,99 8,33')).toEqual([1199, 833]);
  });

  it('ignora datas, versões, CNPJ e números de lei', () => {
    expect(findMoneyValues('14.12.26-10:12')).toEqual([]);
    expect(findMoneyValues('SN PB0000R0000 7.10.6.0')).toEqual([]);
    expect(findMoneyValues('CNPJ: 56.049.397/0001-60')).toEqual([]);
    expect(findMoneyValues('(Lei Federal 12.741/2012)')).toEqual([]);
    expect(findMoneyValues('CARTAO: xxxxxxxxxxxx0000')).toEqual([]);
  });

  it('corrige letras lidas no lugar de números e vírgula com espaço', () => {
    expect(findMoneyValues('R$ 32,9O')).toEqual([3290]);
    expect(findMoneyValues('R$ l59,90')).toEqual([15990]);
    expect(findMoneyValues('R$ 32, 90')).toEqual([3290]);
    expect(findMoneyValues('SOLO,IS')).toEqual([]);
  });
});

describe('findDates', () => {
  it('lê datas com ano de 2 ou 4 dígitos e por extenso', () => {
    expect(findDates('14/12/26 18:08:57')).toEqual(['2026-12-14']);
    expect(findDates('11/11/2026 · 15:34')).toEqual(['2026-11-11']);
    expect(findDates('CEREAIS PV17 14.12.26-10:12')).toEqual(['2026-12-14']);
    expect(findDates(normalizeReceiptText('9 de dez. de 2026 09:42:16'))).toEqual(['2026-12-09']);
    expect(findDates('31/02/2026')).toEqual([]);
  });
});

describe('parseReceipt com as notinhas reais', () => {
  it('Stone parcelada: total, data e 3x', () => {
    const lines = receipt([
      'VIA CLIENTE - COMPRA',
      ['SCARPAN', 'stone'],
      ['CNPJ: 56.049.397/0001-60', '11/11/2026 · 15:34'],
      'RUA EXEMPLO, LOJA 01, CENTRO,',
      '25000000, PETROPOLIS/RJ',
      ['CRÉDITO', 'R$ 159,90'],
      ['3X SEM JUROS DE', 'R$ 53,30'],
      ['MASTERCARD - ******0000', 'AUT P: 000000'],
      ['STONEID: 000000000000', 'ATC: 0003'],
      ['FULANA DE TAL', 'EC: 000000000'],
      'Autorização Mediante a Senha Pessoal',
      ['MASTERCARD', 'SN PB0000R0000 7.10.6.0'],
      ['AID', 'RRN D-XXXX'],
      'A0000000041010',
      ['ONL - Chip', 'PAN SEQ: 00'],
    ]);
    expect(parseReceipt(lines, TODAY)).toEqual({
      amountCents: 15990,
      amountConfidence: 'high',
      date: '2026-11-11',
      installments: 3,
      zeroTotal: false,
    });
  });

  it('Getnet da padaria: valor ao lado de "CREDITO", ano com 2 dígitos', () => {
    const lines = receipt([
      ['Getnet', 'Via Cliente', 'VISA'],
      ['14/12/26 18:08:57', '**** 0000'],
      'PADARIA SINERIA LTDA',
      '31.128.844/0001-60',
      'PETROPOLIS - RJ',
      'CV:000000000 AID:A0000000031010 TERM:00000000',
      ['CREDITO', 'R$ 32,90'],
    ]);
    expect(parseReceipt(lines, TODAY)).toEqual({
      amountCents: 3290,
      amountConfidence: 'high',
      date: '2026-12-14',
      installments: null,
      zeroTotal: false,
    });
  });

  it('NFC-e do Bramil + comprovante: valor com ponto e desalinhado', () => {
    const lines: ReceiptLine[] = [
      ...receipt([
        'CNPJ do Emitente 32.296.378/0024-67',
        'CEREAIS BRAMIL LTDA - PV17',
        'RUA EXEMPLO, 288, QUITANDINHA - PETROPOLIS-RJ, FONE ()',
        'Documento Auxiliar da Nota Fiscal de Consumidor Eletronica',
        '14/12/26 10:11:38 LJ 00017 PDV 011 DOC 468386 OP FULANA',
        ['CODIGO DESCRICAO', 'QTDE UN VL UNIT VL TOTAL'],
        ['1295 INHAME DEDO kg', '0,695KG 11,99 8,33'],
        ['868945 CHICORIA UN', '1UN 3,99 3,99'],
      ]),
      // Coluna da direita meia linha acima da da esquerda, como na foto.
      { text: 'Qtde. Total de Itens', left: 10, top: 340, right: 250, bottom: 364 },
      { text: '2', left: 700, top: 328, right: 712, bottom: 352 },
      { text: 'Valor a Pagar R$', left: 10, top: 380, right: 200, bottom: 404 },
      { text: '12.32', left: 650, top: 362, right: 712, bottom: 386 },
      { text: 'FORMA PAGAMENTO', left: 10, top: 420, right: 200, bottom: 444 },
      { text: 'VALOR PAGO', left: 600, top: 404, right: 712, bottom: 428 },
      { text: 'Cartao Debito', left: 10, top: 460, right: 170, bottom: 484 },
      { text: '12.32', left: 650, top: 444, right: 712, bottom: 468 },
      ...receipt([
        'Consulte pela Chave de Acesso em',
        'www.fazenda.rj.gov.br/nfce/consulta',
        '3326 1232 2963 7800 2467 6531 1000 0707 5211 8209 2092',
        'CONSUMIDOR NAO IDENTIFICADO',
        'NFC-e n. 000070752 Serie 311 14/12/2026 10:12:28',
        'Protocolo de autorizacao: 233262992372840',
        'Data de autorizacao: 14/12/26 10:12:28',
        'Tributos Totais Incidentes (Lei Federal 12.741/2012):',
        'R$ 4,12 33% Federal 40% Estadual 60% Municipal 0%',
        'CNPJ do Emitente 32.296.378/0024-67',
        'CEREAIS BRAMIL LTDA - PV17',
        '14/12/26 10:12:30 LJ 00017 PDV 011 DOC 468387 OP FULANA',
        'COMPROVANTE NAO FISCAL VINCULADO',
        ['COO do documento de compra :', '468386'],
        ['VALOR TOTAL DA COMPRA R$ :', '12.32'],
        ['Cartao Debito R$ :', '12.32'],
        'COMPROV: 502957718 VALOR: 12,32',
        'CEREAIS BRAMIL PV17 14.12.26-10:12',
        'CARTAO: xxxxxxxxxxxx0000',
      ]).map((line) => ({ ...line, top: line.top + 520, bottom: line.bottom + 520 })),
    ];
    expect(parseReceipt(lines, TODAY)).toEqual({
      amountCents: 1232,
      amountConfidence: 'high',
      date: '2026-12-14',
      installments: null,
      zeroTotal: false,
    });
  });

  const laundryHeader = [
    'DISK LAV LAVANDERIA',
    'Rua Exemplo, 31 , Bairro',
    'Petropolis/RJ',
    '25000-000',
    '(24) 0000-0000',
    '****************************************',
    'FULANA DE TAL / CICLANO DE TAL',
    'Tel: 24900000000',
  ];

  it('lavanderia: "(=) Total", ignora PIX, saldo e a previsão de entrega', () => {
    const lines = receipt([
      ...laundryHeader,
      'TICKET: 12060',
      'Lancamento:',
      ['1 COBERTOR CASAL', 'R$ 50,00'],
      ['Subtotal pecas:', 'R$ 50,00'],
      'Total de Itens: 1',
      'Total de Pecas: 1',
      ['(=) Total:', 'R$ 50,00'],
      ['(-) PIX', 'R$ 50,00'],
      ['Saldo:', 'R$ 0,00'],
      ['Credito atual:', 'R$ 0,00'],
      'RETIRAR NA LOJA',
      'Previsao de Entrega: 09/12/2026',
      '(quarta-feira) - 16:00',
      'Emitido em:',
      '4 de 10:13:45',
    ]);
    expect(parseReceipt(lines, TODAY)).toEqual({
      amountCents: 5000,
      amountConfidence: 'high',
      date: null,
      installments: null,
      zeroTotal: false,
    });
  });

  it('lavanderia com total zero: avisa que não há o que lançar', () => {
    const lines = receipt([
      ...laundryHeader,
      'TICKET: 12180',
      ['1 RELAVAGEM', 'R$ 0,00'],
      ['Subtotal pecas:', 'R$ 0,00'],
      ['(=) Total:', 'R$ 0,00'],
      ['Saldo:', 'R$ 0,00'],
      'PAGO',
      'Previsao de Entrega: 12/12/2026',
      'Emitido em:',
      '9 de dez. de 2026 09:42:16',
    ]);
    expect(parseReceipt(lines, TODAY)).toEqual({
      amountCents: null,
      amountConfidence: null,
      date: '2026-12-09',
      installments: null,
      zeroTotal: true,
    });
  });
});

describe('parseReceipt: regras gerais', () => {
  it('não usa o troco nem o valor recebido', () => {
    const lines = receipt([
      ['VALOR TOTAL R$', '87,40'],
      ['DINHEIRO', '100,00'],
      ['TROCO R$', '12,60'],
    ]);
    expect(parseReceipt(lines, TODAY).amountCents).toBe(8740);
  });

  it('com desconto, vale o valor a pagar', () => {
    const lines = receipt([
      ['SUBTOTAL', '95,00'],
      ['DESCONTO', '5,00'],
      ['VALOR A PAGAR', '90,00'],
    ]);
    expect(parseReceipt(lines, TODAY).amountCents).toBe(9000);
  });

  it('sem rótulo: o maior valor, com confiança baixa', () => {
    const lines = receipt(['CAFE 6,50', 'PAO DE QUEIJO 8,00', '14,50']);
    expect(parseReceipt(lines, TODAY)).toMatchObject({
      amountCents: 1450,
      amountConfidence: 'low',
    });
  });

  it('ignora datas futuras e muito antigas', () => {
    expect(parseReceipt(receipt(['TOTAL R$ 10,00', '20/12/2026']), TODAY).date).toBeNull();
    expect(parseReceipt(receipt(['TOTAL R$ 10,00', '01/01/2026']), TODAY).date).toBeNull();
    expect(parseReceipt(receipt(['TOTAL R$ 10,00', '01/12/2026']), TODAY).date).toBe('2026-12-01');
  });

  it('sem texto, não acha nada', () => {
    expect(parseReceipt([], TODAY)).toEqual({
      amountCents: null,
      amountConfidence: null,
      date: null,
      installments: null,
      zeroTotal: false,
    });
  });

  it('parcelado escrito de outros jeitos', () => {
    expect(
      parseReceipt(receipt(['CREDITO PARCELADO LOJA 4X', 'TOTAL R$ 400,00']), TODAY),
    ).toMatchObject({ installments: 4, amountCents: 40000 });
    expect(
      parseReceipt(receipt(['CREDITO A VISTA', 'TOTAL R$ 40,00']), TODAY).installments,
    ).toBeNull();
  });
});

describe('looksRotated e readingScore', () => {
  it('percebe texto em pé (foto deitada)', () => {
    const standing = [
      { text: 'PADARIA SINERIA LTDA', left: 0, top: 0, right: 30, bottom: 400 },
      { text: 'CREDITO R$ 32,90', left: 40, top: 0, right: 70, bottom: 380 },
    ];
    expect(looksRotated(standing)).toBe(true);
    expect(looksRotated(receipt(['PADARIA SINERIA LTDA', 'CREDITO R$ 32,90']))).toBe(false);
  });

  it('prefere a leitura que achou o total por rótulo', () => {
    const good = parseReceipt(receipt([['CREDITO', 'R$ 32,90'], '14/12/26']), TODAY);
    const weak = parseReceipt(receipt(['32,90']), TODAY);
    expect(readingScore(good)).toBeGreaterThan(readingScore(weak));
  });
});

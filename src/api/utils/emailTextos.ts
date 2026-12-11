// Texts of the guest emails, in the guest's language.
//
// `cliente_idioma` is stored when booking (the language the guest browsed the site in) precisely
// to write to them in their language. Emails to the administrators stay in
// Spanish and do not go through here.
//
// The Angular i18n JSON files are not reused: they are different texts and those files live
// in the frontend assets, with paths that change between development and the production build.

export type Idioma = 'es' | 'en' | 'de' | 'no';

interface TextosEmail {
    // Shared
    hola: (nombre: string) => string;
    checkIn: string;
    checkOut: string;
    huespedes: string;
    desdeHora: (hora: string) => string;
    antesHora: (hora: string) => string;
    verReserva: string;
    guardaEmail: string;
    dudas: string;

    // Confirmation
    asuntoConfirmada: string;
    confirmadaTitulo: string;
    confirmadaIntro: string;
    pagado: string;
    politicaNoCancelable: string;
    politicaCancelable: (fecha: string, pct: string) => string;
    hastaPronto: string;

    // Date conflict
    asuntoConflicto: string;
    conflictoTexto: (inicio: string, fin: string) => string;
    conflictoReembolso: (importe: string) => string;
    conflictoOtrasFechas: string;

    // Cancellation
    asuntoCancelada: string;
    canceladaTexto: string;
    reembolsado: string;
    importePagado: string;
    gastosCancelacion: (pct: string) => string;
    reembolsoTexto: (importe: string) => string;
    esperamosVerte: string;

    // Resending the details
    asuntoDatos: string;
    datosIntro: string;
    total: string;

    // Booking details and arrival
    numReserva: string;
    noches: string;
    bebeCuna: string;
    mascota: string;
    si: string;
    alojamiento: (noches: number) => string;
    descuentoNoCancelable: (pct: string) => string;
    suplementoMascota: (noches: number, precio: string) => string;
    ivaExento: string;
    ivaIncluido: (pct: string) => string;
    codigoDescuento: (codigo: string) => string;
    direccion: string;
    verMapa: string;
    llegadaTexto: string;
    calendarioAdjunto: string;
    dudasGeneral: string;

    // Cancellation by the owner (full refund)
    asuntoCanceladaTitular: string;
    canceladaTitularTexto: string;

    // Contact form acknowledgement
    asuntoContacto: string;
    contactoTitulo: string;
    contactoTexto: string;
    contactoNoResponder: string;

    // Custom offer sent from the panel
    asuntoOferta: string;
    ofertaTitulo: string;
    ofertaIntro: string;
    ofertaPrecio: string;
    ofertaMascota: (precio: string) => string;
    ofertaCondiciones: string;
    ofertaCaduca: (fecha: string) => string;
    ofertaBoton: string;
    ofertaNota: string;
}

const es: TextosEmail = {
    hola: n => `Hola ${n},`,
    checkIn: 'Entrada',
    checkOut: 'Salida',
    huespedes: 'Huéspedes',
    desdeHora: h => `a partir de las ${h}`,
    antesHora: h => `antes de las ${h}`,
    verReserva: 'Ver o gestionar mi reserva',
    guardaEmail: 'Guarda este correo: el enlace de arriba es tu acceso privado a la reserva.',
    dudas: 'Si tienes cualquier duda antes de tu llegada, escríbenos a',
    asuntoConfirmada: 'Reserva confirmada — M&H Torremolinos',
    confirmadaTitulo: '¡Tu reserva está confirmada!',
    confirmadaIntro: 'gracias por tu pago. Estaremos encantados de recibirte.',
    pagado: 'Pagado',
    politicaNoCancelable: '⚠ Tarifa no cancelable: esta reserva no admite cancelación ni reembolso.',
    politicaCancelable: (f, p) => `✓ Cancelable hasta el ${f} incluido: se devuelve lo pagado menos un ${p}% de gastos de cancelación.`,
    hastaPronto: '¡Te esperamos!',
    asuntoConflicto: 'No hemos podido completar tu reserva — M&H Torremolinos',
    conflictoTexto: (i, f) => `Lamentablemente, las fechas que elegiste (${i} → ${f}) fueron reservadas por otro huésped mientras se procesaba tu pago.`,
    conflictoReembolso: imp => `<strong>Te hemos devuelto los ${imp} íntegros</strong> al mismo método de pago. Según tu banco, pueden tardar unos días en aparecer.`,
    conflictoOtrasFechas: 'Nos encantaría alojarte en otras fechas: consulta la disponibilidad en',
    asuntoCancelada: 'Reserva cancelada — M&H Torremolinos',
    canceladaTexto: 'Tu reserva ha sido cancelada.',
    reembolsado: 'Reembolsado',
    importePagado: 'Importe pagado',
    gastosCancelacion: pct => `Gastos de cancelación (${pct}%)`,
    reembolsoTexto: imp => `<strong>Se te han devuelto ${imp}</strong> al mismo método de pago. Según tu banco, pueden tardar unos días en aparecer.`,
    esperamosVerte: 'Esperamos poder recibirte en otra ocasión.',
    asuntoDatos: 'Tu reserva — M&H Torremolinos',
    datosIntro: 'estos son los datos de tu reserva con nosotros.',
    total: 'Total',
    numReserva: 'Nº de reserva',
    noches: 'Noches',
    bebeCuna: 'Bebé (cuna)',
    mascota: 'Mascota',
    si: 'Sí',
    alojamiento: n => `Alojamiento (${n} noches)`,
    descuentoNoCancelable: p => `Descuento tarifa no cancelable (${p}%)`,
    suplementoMascota: (n, p) => `Mascota (${n} × ${p})`,
    ivaExento: 'IVA (exento)',
    ivaIncluido: (pct) => `IVA incluido (${pct})`,
    codigoDescuento: (codigo) => `Código de descuento ${codigo}`,
    direccion: 'Dirección',
    verMapa: 'Ver en Google Maps',
    llegadaTexto: 'Unos días antes de tu llegada te enviaremos un enlace para completar en línea el registro de viajeros, obligatorio en España, a través de Hola Huésped.',
    calendarioAdjunto: 'Te adjuntamos la estancia en un archivo de calendario (.ics) para añadirla a tu agenda.',
    dudasGeneral: 'Si tienes cualquier duda, escríbenos a',
    asuntoCanceladaTitular: 'Hemos tenido que cancelar tu reserva — M&H Torremolinos',
    canceladaTitularTexto: 'Lamentamos comunicarte que hemos tenido que cancelar tu reserva. Te devolvemos el importe íntegro y, si te podemos ayudar a encontrar otro alojamiento, escríbenos.',
    asuntoContacto: 'Hemos recibido tu mensaje — M&H Torremolinos',
    contactoTitulo: 'Gracias por escribirnos',
    contactoTexto: 'Hemos recibido tu mensaje y te responderemos lo antes posible.',
    contactoNoResponder: 'Si quieres añadir algo, puedes responder a este correo.',

    asuntoOferta: 'Tu oferta personalizada — M&H Torremolinos',
    ofertaTitulo: 'Tu oferta personalizada',
    ofertaIntro: 'te hemos preparado una oferta para estas fechas y las tenemos reservadas para ti hasta la fecha que ves abajo.',
    ofertaPrecio: 'Precio total',
    ofertaMascota: p => `Si viene tu mascota: ${p} más`,
    ofertaCondiciones: 'Condiciones de la oferta',
    ofertaCaduca: f => `La oferta es válida hasta el ${f}. Después, las fechas vuelven a quedar libres.`,
    ofertaBoton: 'Ver la oferta y reservar',
    ofertaNota: 'En el enlace completas tus datos y pagas con tarjeta. Al terminar recibirás la confirmación de la reserva.'
};

const en: TextosEmail = {
    hola: n => `Hi ${n},`,
    checkIn: 'Check-in',
    checkOut: 'Check-out',
    huespedes: 'Guests',
    desdeHora: h => `from ${h}`,
    antesHora: h => `before ${h}`,
    verReserva: 'View or manage my booking',
    guardaEmail: 'Keep this email: the link above is your private access to the booking.',
    dudas: 'If you have any questions before your arrival, contact us at',
    asuntoConfirmada: 'Booking confirmed — M&H Torremolinos',
    confirmadaTitulo: 'Your booking is confirmed!',
    confirmadaIntro: 'thank you for your payment — we are delighted to welcome you.',
    pagado: 'Paid',
    politicaNoCancelable: '⚠ Non-refundable rate: this booking cannot be cancelled or refunded.',
    politicaCancelable: (f, p) => `✓ Cancellable until ${f} inclusive: the amount paid is refunded minus a ${p}% cancellation fee.`,
    hastaPronto: 'We look forward to seeing you soon!',
    asuntoConflicto: 'Booking could not be completed — M&H Torremolinos',
    conflictoTexto: (i, f) => `Unfortunately, the dates you selected (${i} → ${f}) were booked by another guest while your payment was being processed.`,
    conflictoReembolso: imp => `<strong>Your payment of ${imp} has been refunded in full</strong> to your original payment method. Depending on your bank, it may take a few days to appear.`,
    conflictoOtrasFechas: 'We would love to host you on different dates — check our availability at',
    asuntoCancelada: 'Booking cancelled — M&H Torremolinos',
    canceladaTexto: 'Your booking has been cancelled.',
    reembolsado: 'Refunded',
    importePagado: 'Amount paid',
    gastosCancelacion: pct => `Cancellation fee (${pct}%)`,
    reembolsoTexto: imp => `<strong>${imp} has been refunded</strong> to your original payment method. Depending on your bank, it may take a few days to appear.`,
    esperamosVerte: 'We hope to welcome you another time.',
    asuntoDatos: 'Your booking — M&H Torremolinos',
    datosIntro: 'here are the details of your booking with us.',
    total: 'Total',
    numReserva: 'Booking reference',
    noches: 'Nights',
    bebeCuna: 'Baby (cot)',
    mascota: 'Pet',
    si: 'Yes',
    alojamiento: n => `Accommodation (${n} nights)`,
    descuentoNoCancelable: p => `Non-refundable rate discount (${p}%)`,
    suplementoMascota: (n, p) => `Pet (${n} × ${p})`,
    ivaExento: 'VAT (exempt)',
    ivaIncluido: (pct) => `VAT included (${pct})`,
    codigoDescuento: (codigo) => `Discount code ${codigo}`,
    direccion: 'Address',
    verMapa: 'View on Google Maps',
    llegadaTexto: 'A few days before your arrival we will send you a link to complete the guest registration online, which is required in Spain, through Hola Huésped.',
    calendarioAdjunto: 'Your stay is attached as a calendar file (.ics) so you can add it to your calendar.',
    dudasGeneral: 'If you have any questions, contact us at',
    asuntoCanceladaTitular: 'We have had to cancel your booking — M&H Torremolinos',
    canceladaTitularTexto: 'We are sorry to let you know that we have had to cancel your booking. We are refunding the full amount and, if we can help you find other accommodation, please write to us.',
    asuntoContacto: 'We have received your message — M&H Torremolinos',
    contactoTitulo: 'Thank you for writing to us',
    contactoTexto: 'We have received your message and will reply as soon as possible.',
    contactoNoResponder: 'If you want to add anything, just reply to this email.',

    asuntoOferta: 'Your personal offer — M&H Torremolinos',
    ofertaTitulo: 'Your personal offer',
    ofertaIntro: 'we have prepared an offer for these dates and are holding them for you until the date shown below.',
    ofertaPrecio: 'Total price',
    ofertaMascota: p => `If your pet comes: ${p} extra`,
    ofertaCondiciones: 'Conditions of the offer',
    ofertaCaduca: f => `The offer is valid until ${f}. After that, the dates become available again.`,
    ofertaBoton: 'View the offer and book',
    ofertaNota: 'Through the link you fill in your details and pay by card. When you finish, you will receive the booking confirmation.'
};

const de: TextosEmail = {
    hola: n => `Hallo ${n},`,
    checkIn: 'Anreise',
    checkOut: 'Abreise',
    huespedes: 'Gäste',
    desdeHora: h => `ab ${h} Uhr`,
    antesHora: h => `bis ${h} Uhr`,
    verReserva: 'Buchung ansehen oder verwalten',
    guardaEmail: 'Bewahren Sie diese E-Mail auf: Der Link oben ist Ihr privater Zugang zur Buchung.',
    dudas: 'Bei Fragen vor Ihrer Anreise schreiben Sie uns an',
    asuntoConfirmada: 'Buchung bestätigt — M&H Torremolinos',
    confirmadaTitulo: 'Ihre Buchung ist bestätigt!',
    confirmadaIntro: 'vielen Dank für Ihre Zahlung. Wir freuen uns auf Sie.',
    pagado: 'Bezahlt',
    politicaNoCancelable: '⚠ Nicht stornierbarer Tarif: Diese Buchung kann weder storniert noch erstattet werden.',
    politicaCancelable: (f, p) => `✓ Stornierbar bis einschließlich ${f}: Erstattung des gezahlten Betrags abzüglich ${p} % Stornogebühr.`,
    hastaPronto: 'Wir freuen uns auf Ihren Besuch!',
    asuntoConflicto: 'Ihre Buchung konnte nicht abgeschlossen werden — M&H Torremolinos',
    conflictoTexto: (i, f) => `Leider wurden die von Ihnen gewählten Daten (${i} → ${f}) von einem anderen Gast gebucht, während Ihre Zahlung verarbeitet wurde.`,
    conflictoReembolso: imp => `<strong>Ihre Zahlung von ${imp} wurde vollständig erstattet</strong> auf Ihr ursprüngliches Zahlungsmittel. Je nach Bank kann es einige Tage dauern.`,
    conflictoOtrasFechas: 'Wir würden Sie gerne an anderen Tagen empfangen — sehen Sie die Verfügbarkeit unter',
    asuntoCancelada: 'Buchung storniert — M&H Torremolinos',
    canceladaTexto: 'Ihre Buchung wurde storniert.',
    reembolsado: 'Erstattet',
    importePagado: 'Gezahlter Betrag',
    gastosCancelacion: pct => `Stornogebühr (${pct}%)`,
    reembolsoTexto: imp => `<strong>${imp} wurden erstattet</strong> auf Ihr ursprüngliches Zahlungsmittel. Je nach Bank kann es einige Tage dauern.`,
    esperamosVerte: 'Wir hoffen, Sie ein anderes Mal begrüßen zu dürfen.',
    asuntoDatos: 'Ihre Buchung — M&H Torremolinos',
    datosIntro: 'hier sind die Daten Ihrer Buchung bei uns.',
    total: 'Gesamt',
    numReserva: 'Buchungsnummer',
    noches: 'Nächte',
    bebeCuna: 'Baby (Kinderbett)',
    mascota: 'Haustier',
    si: 'Ja',
    alojamiento: n => `Unterkunft (${n} Nächte)`,
    descuentoNoCancelable: p => `Rabatt nicht stornierbarer Tarif (${p} %)`,
    suplementoMascota: (n, p) => `Haustier (${n} × ${p})`,
    ivaExento: 'MwSt. (befreit)',
    ivaIncluido: (pct) => `inkl. MwSt. (${pct})`,
    codigoDescuento: (codigo) => `Rabattcode ${codigo}`,
    direccion: 'Adresse',
    verMapa: 'In Google Maps ansehen',
    llegadaTexto: 'Einige Tage vor Ihrer Ankunft senden wir Ihnen einen Link, um die in Spanien vorgeschriebene Gästeregistrierung online über Hola Huésped auszufüllen.',
    calendarioAdjunto: 'Ihr Aufenthalt ist als Kalenderdatei (.ics) angehängt, damit Sie ihn in Ihren Kalender übernehmen können.',
    dudasGeneral: 'Bei Fragen schreiben Sie uns an',
    asuntoCanceladaTitular: 'Wir mussten Ihre Buchung stornieren — M&H Torremolinos',
    canceladaTitularTexto: 'Leider müssen wir Ihnen mitteilen, dass wir Ihre Buchung stornieren mussten. Wir erstatten Ihnen den vollen Betrag. Wenn wir Ihnen bei der Suche nach einer anderen Unterkunft helfen können, schreiben Sie uns.',
    asuntoContacto: 'Wir haben Ihre Nachricht erhalten — M&H Torremolinos',
    contactoTitulo: 'Vielen Dank für Ihre Nachricht',
    contactoTexto: 'Wir haben Ihre Nachricht erhalten und antworten Ihnen so bald wie möglich.',
    contactoNoResponder: 'Wenn Sie etwas ergänzen möchten, antworten Sie einfach auf diese E-Mail.',

    asuntoOferta: 'Ihr persönliches Angebot — M&H Torremolinos',
    ofertaTitulo: 'Ihr persönliches Angebot',
    ofertaIntro: 'wir haben für diese Daten ein Angebot für Sie vorbereitet und halten sie bis zu dem unten genannten Datum für Sie frei.',
    ofertaPrecio: 'Gesamtpreis',
    ofertaMascota: p => `Wenn Ihr Haustier mitkommt: ${p} zusätzlich`,
    ofertaCondiciones: 'Bedingungen des Angebots',
    ofertaCaduca: f => `Das Angebot gilt bis zum ${f}. Danach werden die Daten wieder freigegeben.`,
    ofertaBoton: 'Angebot ansehen und buchen',
    ofertaNota: 'Über den Link geben Sie Ihre Daten ein und bezahlen mit Karte. Danach erhalten Sie die Buchungsbestätigung.'
};

const no: TextosEmail = {
    hola: n => `Hei ${n},`,
    checkIn: 'Innsjekking',
    checkOut: 'Utsjekking',
    huespedes: 'Gjester',
    desdeHora: h => `fra kl. ${h}`,
    antesHora: h => `før kl. ${h}`,
    verReserva: 'Se eller administrer bestillingen',
    guardaEmail: 'Ta vare på denne e-posten: lenken over er din private tilgang til bestillingen.',
    dudas: 'Har du spørsmål før ankomst, skriv til oss på',
    asuntoConfirmada: 'Bestilling bekreftet — M&H Torremolinos',
    confirmadaTitulo: 'Bestillingen din er bekreftet!',
    confirmadaIntro: 'takk for betalingen. Vi gleder oss til å ta imot deg.',
    pagado: 'Betalt',
    politicaNoCancelable: '⚠ Ikke-refunderbar pris: denne bestillingen kan ikke kanselleres eller refunderes.',
    politicaCancelable: (f, p) => `✓ Kan kanselleres til og med ${f}: det innbetalte beløpet refunderes minus ${p} % avbestillingsgebyr.`,
    hastaPronto: 'Vi gleder oss til å se deg!',
    asuntoConflicto: 'Vi kunne ikke fullføre bestillingen din — M&H Torremolinos',
    conflictoTexto: (i, f) => `Dessverre ble datoene du valgte (${i} → ${f}) bestilt av en annen gjest mens betalingen din ble behandlet.`,
    conflictoReembolso: imp => `<strong>Betalingen din på ${imp} er refundert i sin helhet</strong> til samme betalingsmåte. Avhengig av banken kan det ta noen dager.`,
    conflictoOtrasFechas: 'Vi vil gjerne ta imot deg på andre datoer — se tilgjengeligheten på',
    asuntoCancelada: 'Bestilling kansellert — M&H Torremolinos',
    canceladaTexto: 'Bestillingen din er kansellert.',
    reembolsado: 'Refundert',
    importePagado: 'Betalt beløp',
    gastosCancelacion: pct => `Avbestillingsgebyr (${pct}%)`,
    reembolsoTexto: imp => `<strong>${imp} er refundert</strong> til samme betalingsmåte. Avhengig av banken kan det ta noen dager.`,
    esperamosVerte: 'Vi håper å kunne ta imot deg en annen gang.',
    asuntoDatos: 'Bestillingen din — M&H Torremolinos',
    datosIntro: 'her er detaljene for bestillingen din hos oss.',
    total: 'Totalt',
    numReserva: 'Bestillingsnummer',
    noches: 'Netter',
    bebeCuna: 'Baby (barneseng)',
    mascota: 'Kjæledyr',
    si: 'Ja',
    alojamiento: n => `Overnatting (${n} netter)`,
    descuentoNoCancelable: p => `Rabatt ikke-refunderbar pris (${p} %)`,
    suplementoMascota: (n, p) => `Kjæledyr (${n} × ${p})`,
    ivaExento: 'MVA (fritatt)',
    ivaIncluido: (pct) => `Inkludert MVA (${pct})`,
    codigoDescuento: (codigo) => `Rabattkode ${codigo}`,
    direccion: 'Adresse',
    verMapa: 'Se i Google Maps',
    llegadaTexto: 'Noen dager før ankomst sender vi deg en lenke for å fylle ut gjesteregistreringen på nett, som er påbudt i Spania, via Hola Huésped.',
    calendarioAdjunto: 'Oppholdet er vedlagt som en kalenderfil (.ics), slik at du kan legge det inn i kalenderen din.',
    dudasGeneral: 'Har du spørsmål, skriv til oss på',
    asuntoCanceladaTitular: 'Vi har dessverre måttet kansellere bestillingen din — M&H Torremolinos',
    canceladaTitularTexto: 'Vi beklager å måtte meddele at vi har måttet kansellere bestillingen din. Vi refunderer hele beløpet, og skriv gjerne til oss hvis vi kan hjelpe deg å finne et annet overnattingssted.',
    asuntoContacto: 'Vi har mottatt meldingen din — M&H Torremolinos',
    contactoTitulo: 'Takk for at du skrev til oss',
    contactoTexto: 'Vi har mottatt meldingen din og svarer så snart som mulig.',
    contactoNoResponder: 'Vil du legge til noe, kan du svare på denne e-posten.',

    asuntoOferta: 'Ditt personlige tilbud — M&H Torremolinos',
    ofertaTitulo: 'Ditt personlige tilbud',
    ofertaIntro: 'vi har laget et tilbud til deg for disse datoene og holder dem av for deg frem til datoen nedenfor.',
    ofertaPrecio: 'Totalpris',
    ofertaMascota: p => `Hvis kjæledyret ditt blir med: ${p} i tillegg`,
    ofertaCondiciones: 'Vilkår for tilbudet',
    ofertaCaduca: f => `Tilbudet gjelder til ${f}. Etter det blir datoene ledige igjen.`,
    ofertaBoton: 'Se tilbudet og bestill',
    ofertaNota: 'Via lenken fyller du inn opplysningene dine og betaler med kort. Når du er ferdig, får du bekreftelsen på bestillingen.'
};

const IDIOMAS: Record<Idioma, TextosEmail> = { es, en, de, no };

// Returns the texts in the guest's language; if it was not stored or is not supported, English.
export function textosEmail(idioma?: string | null): TextosEmail {
    return IDIOMAS[(idioma || '') as Idioma] || IDIOMAS.en;
}

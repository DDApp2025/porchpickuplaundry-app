// Spanish text (usted). The brand name and the word "Runner" stay in English.
// A native Spanish speaker should read this before launch (LAUNCH.md Part F).

import type { Messages } from "./en";
import { es as applyPart } from "./parts/apply";
import { es as runnerPart } from "./parts/runner";
import { es as orderPart } from "./parts/order";
import { es as authPart } from "./parts/auth";
import { es as emailPart } from "./parts/email";

const es: Messages = {
  apply: applyPart,
  runner: runnerPart,
  order: orderPart,
  auth: authPart,
  email: emailPart,
  meta: {
    name: "Español",
    description: "Lavado y doblado con recogida y entrega gratis en Las Vegas, Henderson, Summerlin y North Las Vegas.",
  },
  common: {
    languageLabel: "Idioma",
    footerPlace: "Porch Pickup Laundry, Las Vegas NV",
    terms: "Términos",
    privacy: "Privacidad",
    runnerAgreement: "Acuerdo del Runner",
    liability: "Responsabilidad",
    badgeRunner: "RUNNER",
  },
  status: {
    pending: "Pendiente",
    pending_out_of_area: "Fuera del área de servicio",
    waiting_for_runners: "Esperando Runners",
    accepted: "Aceptado",
    picked_up: "Recogido",
    washing: "Lavando",
    out_for_delivery: "En camino",
    delivered: "Entregado",
    completed: "Completado",
    canceled: "Cancelado",
    no_show: "No estuvo",
    needs_info: "Falta información",
    approved: "Aprobado",
    suspended: "Suspendido",
    rejected: "Rechazado",
    unpaid: "Sin pagar",
    paid: "Pagado",
    waived: "Exonerado",
    transferred: "Transferido",
    processing: "Procesando",
    failed: "Falló",
  },
  dates: {
    windowAm: "Mañana (8am a 12pm)",
    windowPm: "Tarde (12pm a 8pm)",
  },
  rush: {
    todayBy8: "hoy antes de las 8 PM",
    by8On: "antes de las 8 PM el {date}",
    runnerLine: "RUSH: devuélvalo {when}",
    morningOnly: "El servicio Rush está disponible solo para recogidas en la mañana.",
    cutoff: "El servicio Rush se debe reservar antes de las 8 PM de la noche anterior a la recogida.",
  },
  pitch: {
    label: "HÁGASE RUNNER",
    headline: "Gane dinero lavando ropa desde su casa.",
    line: "Recoja la ropa de sus vecinos, lávela y dóblela con su propia lavadora y secadora, y devuélvala. Usted se queda con el {pct}% de cada pedido.",
    applyNow: "Aplique ahora",
    smallLine: "Toma unos 10 minutos. Unirse no cuesta nada.",
    statPay: "Lo que usted gana en un pedido normal de {bags} bolsas",
    statPct: "De cada pedido es para usted",
    statJoin: "Para unirse. Sin cuotas y sin mínimos.",
    benefit1Title: "Trabaje cuando quiera.",
    benefit1Body: "Sin turnos y sin horas mínimas. Acepte solo los pedidos que le acomoden.",
    benefit2Title: "Gane desde su casa.",
    benefit2Body: "El lavado y el doblado se hacen en su casa, a su ritmo.",
    benefit3Title: "Quédese cerca de casa.",
    benefit3Body: "Usted elige los vecindarios donde trabaja, así los viajes son cortos.",
    benefit4Title: "Sepa cuánto gana antes.",
    benefit4Body: "Usted ve cuánto paga un pedido antes de aceptarlo.",
    benefit5Title: "Pago directo a su banco.",
    benefit5Body: "Stripe le envía sus ganancias cuando el pedido se entrega y se paga.",
    benefit6Title: "Gane más con pedidos más grandes.",
    benefit6Body: "Los pedidos Rush pagan {rushPct}% más. Los edredones y las cobijas pagan extra.",
    step1: "Aplique en unos 10 minutos.",
    step2: "Revisamos su solicitud en un plazo de 2 días hábiles.",
    step3: "Empiece a aceptar pedidos cerca de usted.",
    need1: "Un carro y seguro de auto",
    need2: "Licencia de manejar",
    need3: "Lavadora y secadora en casa",
    need4: "Un teléfono inteligente",
    detergent: "Usted usa su propio detergente sin perfume y sus propios materiales.",
    runnerSignIn: "Entrar como Runner",
  },
  home: {
    alreadyRunner: "¿Ya es Runner?",
    whyTitle: "Por qué les gusta a los Runners",
    howTitle: "Cómo funciona",
    howDetail: "Luego, en cada pedido: acéptelo, recoja las bolsas en el porche del cliente, lave y doble la ropa en su casa, devuélvala y reciba su pago.",
    needTitle: "Lo que necesita",
    payTitle: "Cómo le pagamos",
    payKeep: "Usted se queda con el {pct}% de cada pedido, incluidos los cargos Rush y los artículos especiales como edredones y camas de perro.",
    payHow: "Le pagamos por medio de Stripe. Cuando el pedido se entrega y el cliente paga, su parte se envía a su cuenta de Stripe, y Stripe la deposita en su banco.",
    customerLine: "¿Quiere programar una recogida? Visite",
  },
};

export default es;

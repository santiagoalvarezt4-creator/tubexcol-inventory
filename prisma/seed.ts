import "dotenv/config";
import { hash } from "bcryptjs";
import {
  ContractStatus,
  ItemType,
  LotStatus,
  MaintenanceStatus,
  MaintenanceType,
  MovementType,
  Prisma,
  ProductionOrderStatus,
  QualityVerdict,
  QuotationStatus,
  ReceiptStatus,
  ReservationStatus,
  Role,
  SaleOrderStatus,
  ThirdPartyType,
  UnitType,
  WorldOfficeDocType,
  WorldOfficeSyncStatus,
} from "../src/generated/prisma/client";
import { prisma } from "../src/lib/prisma";

const SEED_PASSWORD_PLAINTEXT = "Tubexcol2026*";
const BCRYPT_SALT_ROUNDS = 10;
const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

function offsetMinutes(base: Date, minutes: number): Date {
  return new Date(base.getTime() + minutes * MINUTE_MS);
}

function offsetHours(base: Date, hours: number): Date {
  return new Date(base.getTime() + hours * HOUR_MS);
}

function offsetDays(base: Date, days: number): Date {
  return new Date(base.getTime() + days * DAY_MS);
}

// UUIDs determinísticos para registros sin clave natural única (líneas internas y Kardex semilla)
const INTERNAL_LINE_1_ID = "01950000-0000-7000-8000-000000000004";
const INTERNAL_LINE_2_ID = "01950000-0000-7000-8000-000000000005";

interface SeedUser {
  readonly email: string;
  readonly name: string;
  readonly role: Role;
}

interface SeedCategory {
  readonly name: string;
  readonly slug: string;
  readonly description: string;
}

interface SeedLocation {
  readonly name: string;
  readonly description: string;
}

interface SeedExternalThirdParty {
  readonly key: string;
  readonly name: string;
  readonly documentNit: string;
  readonly type: ThirdPartyType;
  readonly contactPhone: string;
}

interface SeedItem {
  readonly sku: string;
  readonly barcode: string;
  readonly name: string;
  readonly description: string;
  readonly itemType: ItemType;
  readonly isCustomTube?: boolean;
  readonly categorySlug: string;
  readonly unitType: UnitType;
  readonly diameter: string | null;
  readonly lengthMeters: string | null;
  readonly initialStockOnCreate: string;
  readonly minStock: string;
  readonly unitCostCop: string;
}

interface SeedMachine {
  readonly code: string;
  readonly name: string;
  readonly currentItemSku: string | null;
}

interface SeedRecipeIngredient {
  readonly materialSku: string;
  readonly quantityRequired: string;
}

interface SeedRecipe {
  readonly code: string;
  readonly name: string;
  readonly outputItemSku: string;
  readonly outputQuantity: string;
  readonly notes: string;
  readonly ingredients: readonly SeedRecipeIngredient[];
}

interface SeedMovement {
  readonly id: string;
  readonly itemSku: string;
  readonly userEmail: string;
  readonly locationName: string;
  readonly thirdPartyKey: string | null;
  readonly lotBarcode: string | null;
  readonly saleCode: string | null;
  readonly productionOrderCode: string | null;
  readonly type: MovementType;
  readonly quantity: string;
  readonly referenceDoc: string;
  readonly notes: string;
  readonly createdAt: Date;
}

const USERS: readonly SeedUser[] = [
  {
    email: "soporte@tubexcol.com",
    name: "Soporte Plataforma (Superadmin)",
    role: Role.SUPERADMIN,
  },
  {
    email: "admin@tubexcol.com",
    name: "Carlos Andrés Mejía (Gerencia)",
    role: Role.ADMIN,
  },
  {
    email: "logistica@tubexcol.com",
    name: "Andrés Felipe Vargas (Logística)",
    role: Role.LOGISTICA,
  },
  {
    email: "contabilidad@tubexcol.com",
    name: "Diana Patricia Morales (Contabilidad)",
    role: Role.CONTABILIDAD,
  },
  {
    email: "produccion@tubexcol.com",
    name: "Héctor Fabio Quintero (Jefe de Extrusión)",
    role: Role.PRODUCCION,
  },
  {
    email: "operario@tubexcol.com",
    name: "Miguel Ángel Castaño (Operario de Máquina)",
    role: Role.OPERARIO_MAQUINA,
  },
  {
    email: "bodega@tubexcol.com",
    name: "Jorge Iván Ramírez (Almacén PT)",
    role: Role.BODEGUERO,
  },
  {
    email: "ventas@tubexcol.com",
    name: "Laura Sofía Gómez (Asesor Comercial)",
    role: Role.VENTAS,
  },
];

const CATEGORIES: readonly SeedCategory[] = [
  {
    name: "PVC Presión",
    slug: "pvc-presion",
    description:
      "Tubería PVC de presión RDE fabricada bajo norma NTC 382 para redes de agua potable y conducción a presión.",
  },
  {
    name: "Tubería PVC Conduit",
    slug: "tuberia-pvc-conduit",
    description:
      "Tubería PVC conduit bajo norma NTC 979 para canalización y protección de cableado eléctrico.",
  },
  {
    name: "Tubería Sanitaria y Aguas Lluvias",
    slug: "tuberia-sanitaria-aguas-lluvias",
    description:
      "Tubería PVC sanitaria bajo norma NTC 1087 para evacuación de aguas residuales y aguas lluvias.",
  },
  {
    name: "Tubería Ventilación",
    slug: "tuberia-ventilacion",
    description:
      "Tubería PVC para ramales de ventilación de sistemas sanitarios en edificaciones.",
  },
  {
    name: "Tubería Coextruida",
    slug: "tuberia-coextruida",
    description:
      "Tubería PVC coextruida de pared compuesta para redes de drenaje y alcantarillado.",
  },
  {
    name: "Tubería Conduit SCH 40",
    slug: "tuberia-conduit-sch-40",
    description:
      "Tubería PVC conduit de pared gruesa SCH 40 para instalaciones eléctricas de mayor exigencia mecánica.",
  },
  {
    name: "Accesorios y Soldaduras PVC",
    slug: "accesorios-soldaduras-pvc",
    description:
      "Codos, tees, uniones y reducciones en PVC, además de soldaduras y limpiadores para unión de tubería.",
  },
  {
    name: "Materias Primas y Compuestos",
    slug: "materias-primas-compuestos",
    description:
      "Resina PVC suspensión, aditivos, estabilizantes, cargas minerales y scrap molido reutilizable en extrusión.",
  },
];

const LOCATIONS: readonly SeedLocation[] = [
  {
    name: "Almacén Materias Primas",
    description:
      "Bodega de silos, big-bags y sacos de resina PVC, carbonato de calcio, ceras y estabilizantes térmicos.",
  },
  {
    name: "Planta Extrusión",
    description:
      "Nave industrial de líneas de extrusión, enfriamiento, acampanado y control dimensional en línea.",
  },
  {
    name: "Bodega Producto Terminado",
    description:
      "Almacén y patios techados de tubería PVC conforme, accesorios y soldaduras listos para venta o reserva.",
  },
  {
    name: "Zona Despachos",
    description:
      "Muelle de alistamiento, verificación por código de barras y cargue de vehículos hacia clientes.",
  },
  {
    name: "Zona Scrap / Reproceso",
    description:
      "Área de cuarentena y molino para tubería no conforme, recortes de arranque y scrap PVC molido.",
  },
];

const EXTERNAL_THIRD_PARTIES: readonly SeedExternalThirdParty[] = [
  {
    key: "constructora-sabana",
    name: "Constructora Sabana S.A.S.",
    documentNit: "900458120-3",
    type: ThirdPartyType.CLIENTE,
    contactPhone: "+57 601 745 8210",
  },
  {
    key: "ferreteria-el-constructor",
    name: "Ferretería El Constructor",
    documentNit: "901124890-7",
    type: ThirdPartyType.CLIENTE,
    contactPhone: "+57 312 489 6520",
  },
  {
    key: "petroquimica-colombiana",
    name: "Petroquímica Colombiana S.A.",
    documentNit: "890400215-1",
    type: ThirdPartyType.PROVEEDOR,
    contactPhone: "+57 605 668 5100",
  },
  {
    key: "quimicos-valle",
    name: "Químicos Industriales del Valle S.A.S.",
    documentNit: "900614780-5",
    type: ThirdPartyType.PROVEEDOR,
    contactPhone: "+57 602 485 3390",
  },
];

const ITEMS: readonly SeedItem[] = [
  // --- Materias Primas e Insumos en KG ---
  {
    sku: "MP-RES-K67",
    barcode: "TBX-MP-RES-K67",
    name: "Resina PVC Suspensión K-67",
    description:
      "Resina homopolímero de cloruro de polivinilo grado tubería rígida K-67 en big-bags de 1.000 kg.",
    itemType: ItemType.MATERIA_PRIMA,
    categorySlug: "materias-primas-compuestos",
    unitType: UnitType.KG,
    diameter: null,
    lengthMeters: null,
    // Stock construido mediante ENTRADA_MP (+5000.000) y CONSUMO_PRODUCCION (-310.000) -> 4690.000 kg
    initialStockOnCreate: "0.000",
    minStock: "1500.000",
    unitCostCop: "5200.00",
  },
  {
    sku: "MP-CER-PAR",
    barcode: "TBX-MP-CER-PAR",
    name: "Cera Parafínica Industrial",
    description:
      "Lubricante externo de parafina refinada para control de fricción en cabezal de extrusión.",
    itemType: ItemType.MATERIA_PRIMA,
    categorySlug: "materias-primas-compuestos",
    unitType: UnitType.KG,
    diameter: null,
    lengthMeters: null,
    initialStockOnCreate: "450.000",
    minStock: "120.000",
    unitCostCop: "8900.00",
  },
  {
    sku: "MP-CAR-CAL",
    barcode: "TBX-MP-CAR-CAL",
    name: "Carbonato de Calcio Micronizado",
    description:
      "Carga mineral de carbonato de calcio tratado con ácido esteárico para rigidez y acabado superficial.",
    itemType: ItemType.MATERIA_PRIMA,
    categorySlug: "materias-primas-compuestos",
    unitType: UnitType.KG,
    diameter: null,
    lengthMeters: null,
    initialStockOnCreate: "2400.000",
    minStock: "800.000",
    unitCostCop: "950.00",
  },
  {
    sku: "MP-EST-CAZN",
    barcode: "TBX-MP-EST-CAZN",
    name: "Estabilizante Térmico Ca-Zn",
    description:
      "Estabilizante térmico libre de plomo base Calcio-Zinc apto para tubería de agua potable y sanitaria.",
    itemType: ItemType.MATERIA_PRIMA,
    categorySlug: "materias-primas-compuestos",
    unitType: UnitType.KG,
    diameter: null,
    lengthMeters: null,
    initialStockOnCreate: "380.000",
    minStock: "150.000",
    unitCostCop: "16400.00",
  },
  {
    sku: "SCR-PVC-MOL",
    barcode: "TBX-SCR-PVC-MOL",
    name: "Scrap PVC Molido Reutilizable",
    description:
      "PVC rígido limpio recuperado de arranques y rechazos dimensionales, triturado para reformulación.",
    itemType: ItemType.SCRAP,
    categorySlug: "materias-primas-compuestos",
    unitType: UnitType.KG,
    diameter: null,
    lengthMeters: null,
    initialStockOnCreate: "620.000",
    minStock: "200.000",
    unitCostCop: "2100.00",
  },

  // --- Productos Terminados Tubexcol (6 líneas + accesorios + tubo especial a medida) ---
  {
    sku: "TUB-SAN-4-6M",
    barcode: "TBX-TUB-SAN-4-6M",
    name: 'Tubo PVC Sanitario 4" x 6m (NTC 1087)',
    description:
      "Tubería PVC sanitaria color amarillo/crema de 4 pulgadas, longitud 6 metros, unión campana soldada.",
    itemType: ItemType.PRODUCTO_TERMINADO,
    categorySlug: "tuberia-sanitaria-aguas-lluvias",
    unitType: UnitType.UNIDAD,
    diameter: '4"',
    lengthMeters: "6.00",
    initialStockOnCreate: "75.000",
    minStock: "50.000",
    unitCostCop: "48500.00",
  },
  {
    sku: "TUB-SAN-3-6M",
    barcode: "TBX-TUB-SAN-3-6M",
    name: 'Tubo PVC Sanitario 3" x 6m (NTC 1087)',
    description:
      "Tubería PVC sanitaria de 3 pulgadas, longitud 6 metros, para bajantes y desagües residenciales.",
    itemType: ItemType.PRODUCTO_TERMINADO,
    categorySlug: "tuberia-sanitaria-aguas-lluvias",
    unitType: UnitType.UNIDAD,
    diameter: '3"',
    lengthMeters: "6.00",
    // En DB vacía arranca en 0 y recibe +100 (OP-2026-0010), reserva 30 (RES-2026-0001) y venta -20 (VTA-2026-0001)
    initialStockOnCreate: "0.000",
    minStock: "40.000",
    unitCostCop: "34200.00",
  },
  {
    sku: "TUB-SAN-2-6M",
    barcode: "TBX-TUB-SAN-2-6M",
    name: 'Tubo PVC Sanitario 2" x 6m (NTC 1087)',
    description:
      "Tubería PVC sanitaria de 2 pulgadas, longitud 6 metros, para ramales de ventilación y lavamanos.",
    itemType: ItemType.PRODUCTO_TERMINADO,
    categorySlug: "tuberia-sanitaria-aguas-lluvias",
    unitType: UnitType.UNIDAD,
    diameter: '2"',
    lengthMeters: "6.00",
    initialStockOnCreate: "95.000",
    minStock: "60.000",
    unitCostCop: "21800.00",
  },
  {
    sku: "TUB-PRE-12-6M",
    barcode: "TBX-TUB-PRE-12-6M",
    name: 'Tubo PVC Presión RDE 9 1/2" x 6m (NTC 382)',
    description:
      "Tubería PVC blanca de alta presión RDE 9 (500 PSI) de 1/2 pulgada, longitud 6 metros, apta para agua potable.",
    itemType: ItemType.PRODUCTO_TERMINADO,
    categorySlug: "pvc-presion",
    unitType: UnitType.UNIDAD,
    diameter: '1/2"',
    lengthMeters: "6.00",
    initialStockOnCreate: "150.000",
    minStock: "100.000",
    unitCostCop: "12900.00",
  },
  {
    sku: "TUB-PRE-2-6M",
    barcode: "TBX-TUB-PRE-2-6M",
    name: 'Tubo PVC Presión RDE 21 2" x 6m (NTC 382)',
    description:
      "Tubería PVC presión RDE 21 (200 PSI) de 2 pulgadas, longitud 6 metros, para redes hidráulicas y riego.",
    itemType: ItemType.PRODUCTO_TERMINADO,
    categorySlug: "pvc-presion",
    unitType: UnitType.UNIDAD,
    diameter: '2"',
    lengthMeters: "6.00",
    initialStockOnCreate: "62.000",
    minStock: "45.000",
    unitCostCop: "38900.00",
  },
  {
    sku: "TUB-CON-12-ML",
    barcode: "TBX-TUB-CON-12-ML",
    name: 'Tubería Conduit PVC Pesada 1/2" (NTC 979)',
    description:
      "Tubería conduit PVC verde/gris tipo pesado de 1/2 pulgada vendida por metro lineal para instalaciones eléctricas RETIE.",
    itemType: ItemType.PRODUCTO_TERMINADO,
    categorySlug: "tuberia-pvc-conduit",
    unitType: UnitType.METRO_LINEAL,
    diameter: '1/2"',
    lengthMeters: null,
    initialStockOnCreate: "180.000",
    minStock: "300.000",
    unitCostCop: "3650.00",
  },
  {
    sku: "TUB-VEN-2-6M",
    barcode: "TBX-TUB-VEN-2-6M",
    name: 'Tubo PVC Ventilación 2" x 6m (NTC 1087)',
    description:
      "Tubería PVC liviana para redes de ventilación sanitaria en edificios y vivienda multifamiliar.",
    itemType: ItemType.PRODUCTO_TERMINADO,
    categorySlug: "tuberia-ventilacion",
    unitType: UnitType.UNIDAD,
    diameter: '2"',
    lengthMeters: "6.00",
    initialStockOnCreate: "85.000",
    minStock: "40.000",
    unitCostCop: "18400.00",
  },
  {
    sku: "TUB-COE-4-6M",
    barcode: "TBX-TUB-COE-4-6M",
    name: 'Tubo PVC Coextruido Alcantarillado 4" x 6m',
    description:
      "Tubería PVC coextruida de pared tricapa con núcleo celular y pared interior lisa de alta fluidez.",
    itemType: ItemType.PRODUCTO_TERMINADO,
    categorySlug: "tuberia-coextruida",
    unitType: UnitType.UNIDAD,
    diameter: '4"',
    lengthMeters: "6.00",
    initialStockOnCreate: "54.000",
    minStock: "35.000",
    unitCostCop: "42900.00",
  },
  {
    sku: "TUB-SCH40-1-6M",
    barcode: "TBX-TUB-SCH40-1-6M",
    name: 'Tubo PVC Conduit SCH 40 1" x 6m',
    description:
      "Tubería PVC conduit cédula 40 pared gruesa de 1 pulgada para acometidas eléctricas subterráneas e industriales.",
    itemType: ItemType.PRODUCTO_TERMINADO,
    categorySlug: "tuberia-conduit-sch-40",
    unitType: UnitType.UNIDAD,
    diameter: '1"',
    lengthMeters: "6.00",
    initialStockOnCreate: "24.000",
    minStock: "40.000",
    unitCostCop: "29500.00",
  },
  {
    sku: "TUB-ESP-4-45M",
    barcode: "TBX-TUB-ESP-4-45M",
    name: 'Tubo PVC Sanitario Especial 4" x 4.5m (Bajo Pedido)',
    description:
      "Tubería sanitaria fabricada a longitud especial de 4.5 metros exclusivamente contra orden de venta o reserva.",
    itemType: ItemType.PRODUCTO_TERMINADO,
    isCustomTube: true,
    categorySlug: "tuberia-sanitaria-aguas-lluvias",
    unitType: UnitType.UNIDAD,
    diameter: '4"',
    lengthMeters: "4.50",
    initialStockOnCreate: "0.000",
    minStock: "0.000",
    unitCostCop: "39800.00",
  },
  {
    sku: "ACC-COD-4-90",
    barcode: "TBX-ACC-COD-4-90",
    name: 'Codo PVC Sanitario 90° x 4" (NTC 1341)',
    description:
      "Accesorio codo sanitario 90 grados campana-campana de 4 pulgadas en PVC rígido.",
    itemType: ItemType.PRODUCTO_TERMINADO,
    categorySlug: "accesorios-soldaduras-pvc",
    unitType: UnitType.PIEZA,
    diameter: '4"',
    lengthMeters: null,
    initialStockOnCreate: "145.000",
    minStock: "80.000",
    unitCostCop: "9400.00",
  },
  {
    sku: "ACC-TEE-2-PRE",
    barcode: "TBX-ACC-TEE-2-PRE",
    name: 'Tee PVC Presión Lisa 2" (NTC 1339)',
    description:
      "Accesorio tee lisa para tubería PVC de presión de 2 pulgadas, unión por soldadura solvente.",
    itemType: ItemType.PRODUCTO_TERMINADO,
    categorySlug: "accesorios-soldaduras-pvc",
    unitType: UnitType.PIEZA,
    diameter: '2"',
    lengthMeters: null,
    initialStockOnCreate: "120.000",
    minStock: "100.000",
    unitCostCop: "6800.00",
  },
  {
    sku: "SOL-PVC-1G",
    barcode: "TBX-SOL-PVC-1G",
    name: "Soldadura Líquida PVC Alta Presión x 1 Galón",
    description:
      "Cemento solvente de viscosidad media-alta para tubería PVC presión y sanitaria hasta 6 pulgadas.",
    itemType: ItemType.INSUMO_CONSUMIBLE,
    categorySlug: "accesorios-soldaduras-pvc",
    unitType: UnitType.GALON,
    diameter: null,
    lengthMeters: null,
    initialStockOnCreate: "14.000",
    minStock: "20.000",
    unitCostCop: "118500.00",
  },
  {
    sku: "LIM-PVC-1G",
    barcode: "TBX-LIM-PVC-1G",
    name: "Limpiador Removedor PVC Industrial x 1 Galón",
    description:
      "Limpiador químico preparador de superficies para remoción de grasas e impurezas antes de soldar PVC.",
    itemType: ItemType.INSUMO_CONSUMIBLE,
    categorySlug: "accesorios-soldaduras-pvc",
    unitType: UnitType.GALON,
    diameter: null,
    lengthMeters: null,
    initialStockOnCreate: "32.000",
    minStock: "15.000",
    unitCostCop: "64000.00",
  },
];

const MACHINES: readonly SeedMachine[] = [
  {
    code: "EXT-01",
    name: "Extrusora Línea 1 - Presión/Sanitaria",
    currentItemSku: "TUB-SAN-3-6M",
  },
  {
    code: "EXT-02",
    name: "Extrusora Línea 2 - Conduit/Coextruida",
    currentItemSku: "TUB-COE-4-6M",
  },
];

const RECIPES: readonly SeedRecipe[] = [
  // 1. Tubería Sanitaria y Aguas Lluvias (3", 4", 2" y especial 4" x 4.5m)
  {
    code: "REC-SAN3-V1",
    name: 'Fórmula 100% Resina Virgen — Tubo Sanitario 3" x 6m',
    outputItemSku: "TUB-SAN-3-6M",
    outputQuantity: "1.000",
    notes:
      "Compuesto base de 4.000 kg por tubo con 100% resina PVC virgen K-67. Mayor costo unitario y acabado premium.",
    ingredients: [
      { materialSku: "MP-RES-K67", quantityRequired: "3.100" },
      { materialSku: "MP-CAR-CAL", quantityRequired: "0.700" },
      { materialSku: "MP-EST-CAZN", quantityRequired: "0.140" },
      { materialSku: "MP-CER-PAR", quantityRequired: "0.060" },
    ],
  },
  {
    code: "REC-SAN3-SC2",
    name: 'Fórmula con 15% Scrap PVC Molido — Tubo Sanitario 3" x 6m',
    outputItemSku: "TUB-SAN-3-6M",
    outputQuantity: "1.000",
    notes:
      "Compuesto base de 4.000 kg incorporando 0.600 kg (15%) de Scrap PVC molido limpio para optimizar costo de manufactura.",
    ingredients: [
      { materialSku: "MP-RES-K67", quantityRequired: "2.500" },
      { materialSku: "SCR-PVC-MOL", quantityRequired: "0.600" },
      { materialSku: "MP-CAR-CAL", quantityRequired: "0.700" },
      { materialSku: "MP-EST-CAZN", quantityRequired: "0.140" },
      { materialSku: "MP-CER-PAR", quantityRequired: "0.060" },
    ],
  },
  {
    code: "REC-SAN4-SC1",
    name: 'Fórmula Estándar con Scrap — Tubo Sanitario 4" x 6m',
    outputItemSku: "TUB-SAN-4-6M",
    outputQuantity: "1.000",
    notes:
      "Fórmula sanitaria NTC 1087 de 4 pulgadas con incorporación controlada de Scrap PVC molido.",
    ingredients: [
      { materialSku: "MP-RES-K67", quantityRequired: "4.200" },
      { materialSku: "SCR-PVC-MOL", quantityRequired: "0.750" },
      { materialSku: "MP-CAR-CAL", quantityRequired: "1.100" },
      { materialSku: "MP-EST-CAZN", quantityRequired: "0.180" },
      { materialSku: "MP-CER-PAR", quantityRequired: "0.090" },
    ],
  },
  {
    code: "REC-SAN2-SC1",
    name: 'Fórmula Estándar con Scrap — Tubo Sanitario 2" x 6m',
    outputItemSku: "TUB-SAN-2-6M",
    outputQuantity: "1.000",
    notes:
      "Fórmula sanitaria NTC 1087 de 2 pulgadas para bajantes y desagües livianos.",
    ingredients: [
      { materialSku: "MP-RES-K67", quantityRequired: "1.650" },
      { materialSku: "SCR-PVC-MOL", quantityRequired: "0.300" },
      { materialSku: "MP-CAR-CAL", quantityRequired: "0.450" },
      { materialSku: "MP-EST-CAZN", quantityRequired: "0.080" },
      { materialSku: "MP-CER-PAR", quantityRequired: "0.040" },
    ],
  },
  {
    code: "REC-ESP4-V1",
    name: 'Fórmula Virgen a Medida — Tubo Sanitario Especial 4" x 4.5m',
    outputItemSku: "TUB-ESP-4-45M",
    outputQuantity: "1.000",
    notes:
      "Formulación proporcional para corte especial de 4.5 metros bajo pedido de cliente.",
    ingredients: [
      { materialSku: "MP-RES-K67", quantityRequired: "3.750" },
      { materialSku: "MP-CAR-CAL", quantityRequired: "0.850" },
      { materialSku: "MP-EST-CAZN", quantityRequired: "0.140" },
      { materialSku: "MP-CER-PAR", quantityRequired: "0.060" },
    ],
  },
  // 2. PVC Presión (1/2" RDE 9 y 2" RDE 21)
  {
    code: "REC-PRE12-V1",
    name: 'Fórmula Alta Presión 100% Virgen — Tubo Presión RDE 9 1/2" x 6m',
    outputItemSku: "TUB-PRE-12-6M",
    outputQuantity: "1.000",
    notes:
      "Fórmula NTC 382 apta para agua potable (500 PSI), 100% resina virgen K-67 libre de plomo.",
    ingredients: [
      { materialSku: "MP-RES-K67", quantityRequired: "1.120" },
      { materialSku: "MP-CAR-CAL", quantityRequired: "0.150" },
      { materialSku: "MP-EST-CAZN", quantityRequired: "0.050" },
      { materialSku: "MP-CER-PAR", quantityRequired: "0.030" },
    ],
  },
  {
    code: "REC-PRE2-V1",
    name: 'Fórmula Presión Hidráulica 100% Virgen — Tubo Presión RDE 21 2" x 6m',
    outputItemSku: "TUB-PRE-2-6M",
    outputQuantity: "1.000",
    notes:
      "Fórmula NTC 382 para conducción hidráulica a 200 PSI con estabilizante Ca-Zn.",
    ingredients: [
      { materialSku: "MP-RES-K67", quantityRequired: "3.250" },
      { materialSku: "MP-CAR-CAL", quantityRequired: "0.550" },
      { materialSku: "MP-EST-CAZN", quantityRequired: "0.130" },
      { materialSku: "MP-CER-PAR", quantityRequired: "0.070" },
    ],
  },
  // 3. Tubería PVC Conduit
  {
    code: "REC-CON12-SC1",
    name: 'Fórmula Conduit RETIE — Tubería Conduit Pesada 1/2" (por m lineal)',
    outputItemSku: "TUB-CON-12-ML",
    outputQuantity: "1.000",
    notes:
      "Formulación por metro lineal bajo norma NTC 979 con incorporación de Scrap limpio.",
    ingredients: [
      { materialSku: "MP-RES-K67", quantityRequired: "0.175" },
      { materialSku: "SCR-PVC-MOL", quantityRequired: "0.035" },
      { materialSku: "MP-CAR-CAL", quantityRequired: "0.045" },
      { materialSku: "MP-EST-CAZN", quantityRequired: "0.010" },
      { materialSku: "MP-CER-PAR", quantityRequired: "0.005" },
    ],
  },
  // 4. Tubería Ventilación
  {
    code: "REC-VEN2-SC1",
    name: 'Fórmula Liviana con Scrap — Tubo Ventilación 2" x 6m',
    outputItemSku: "TUB-VEN-2-6M",
    outputQuantity: "1.000",
    notes:
      "Formulación optimizada para ductos de ventilación sanitaria con 17% de Scrap PVC molido.",
    ingredients: [
      { materialSku: "MP-RES-K67", quantityRequired: "1.250" },
      { materialSku: "SCR-PVC-MOL", quantityRequired: "0.350" },
      { materialSku: "MP-CAR-CAL", quantityRequired: "0.380" },
      { materialSku: "MP-EST-CAZN", quantityRequired: "0.060" },
      { materialSku: "MP-CER-PAR", quantityRequired: "0.030" },
    ],
  },
  // 5. Tubería Coextruida
  {
    code: "REC-COE4-SC1",
    name: 'Fórmula Tricapa Núcleo Reciclado — Tubo Coextruido 4" x 6m',
    outputItemSku: "TUB-COE-4-6M",
    outputQuantity: "1.000",
    notes:
      "Coextrusión tricapa: capas externa/interna en resina virgen K-67 y núcleo estructural con Scrap PVC.",
    ingredients: [
      { materialSku: "MP-RES-K67", quantityRequired: "3.400" },
      { materialSku: "SCR-PVC-MOL", quantityRequired: "1.100" },
      { materialSku: "MP-CAR-CAL", quantityRequired: "0.950" },
      { materialSku: "MP-EST-CAZN", quantityRequired: "0.160" },
      { materialSku: "MP-CER-PAR", quantityRequired: "0.090" },
    ],
  },
  // 6. Tubería Conduit SCH 40
  {
    code: "REC-SCH40-1-V1",
    name: 'Fórmula Pared Gruesa Industrial — Tubo Conduit SCH 40 1" x 6m',
    outputItemSku: "TUB-SCH40-1-6M",
    outputQuantity: "1.000",
    notes:
      "Fórmula de alta resistencia al impacto mecánico para canalización eléctrica subterránea SCH 40.",
    ingredients: [
      { materialSku: "MP-RES-K67", quantityRequired: "2.150" },
      { materialSku: "MP-CAR-CAL", quantityRequired: "0.320" },
      { materialSku: "MP-EST-CAZN", quantityRequired: "0.090" },
      { materialSku: "MP-CER-PAR", quantityRequired: "0.040" },
    ],
  },
  // Accesorios moldeados PVC (para cobertura completa de productos terminados)
  {
    code: "REC-ACC-COD4",
    name: 'Fórmula Inyección Sanitaria — Codo PVC 90° x 4"',
    outputItemSku: "ACC-COD-4-90",
    outputQuantity: "1.000",
    notes: "Compuesto de inyección PVC rígido NTC 1341 por pieza terminada.",
    ingredients: [
      { materialSku: "MP-RES-K67", quantityRequired: "0.420" },
      { materialSku: "MP-CAR-CAL", quantityRequired: "0.080" },
      { materialSku: "MP-EST-CAZN", quantityRequired: "0.018" },
      { materialSku: "MP-CER-PAR", quantityRequired: "0.008" },
    ],
  },
  {
    code: "REC-ACC-TEE2",
    name: 'Fórmula Inyección Presión — Tee PVC Lisa 2"',
    outputItemSku: "ACC-TEE-2-PRE",
    outputQuantity: "1.000",
    notes: "Compuesto de inyección PVC alta presión NTC 1339 por pieza.",
    ingredients: [
      { materialSku: "MP-RES-K67", quantityRequired: "0.310" },
      { materialSku: "MP-CAR-CAL", quantityRequired: "0.040" },
      { materialSku: "MP-EST-CAZN", quantityRequired: "0.014" },
      { materialSku: "MP-CER-PAR", quantityRequired: "0.006" },
    ],
  },
];

function buildErpMovements(now: Date): readonly SeedMovement[] {
  const finishedOrderBase = offsetDays(now, -3);

  return [
    {
      id: "01960000-0000-7000-8000-000000000201",
      itemSku: "MP-RES-K67",
      userEmail: "contabilidad@tubexcol.com",
      locationName: "Almacén Materias Primas",
      thirdPartyKey: "petroquimica-colombiana",
      lotBarcode: "LOT-MP-2026-0001",
      saleCode: null,
      productionOrderCode: null,
      type: MovementType.ENTRADA_MP,
      quantity: "5000.000",
      referenceDoc: "RMR-2026-0001",
      notes:
        "Aprobación contable e ingreso a almacén de 5 big-bags de Resina PVC K-67.",
      createdAt: offsetDays(now, -5),
    },
    {
      id: "01960000-0000-7000-8000-000000000202",
      itemSku: "MP-RES-K67",
      userEmail: "produccion@tubexcol.com",
      locationName: "Planta Extrusión",
      thirdPartyKey: "linea-extrusion-1",
      lotBarcode: "LOT-MP-2026-0001",
      saleCode: null,
      productionOrderCode: "OP-2026-0010",
      type: MovementType.CONSUMO_PRODUCCION,
      quantity: "310.000",
      referenceDoc: "OP-2026-0010",
      notes:
        "Consumo de resina virgen K-67 para lote de 100 tubos (receta REC-SAN3-V1).",
      createdAt: finishedOrderBase,
    },
    {
      id: "01960000-0000-7000-8000-000000000203",
      itemSku: "MP-CAR-CAL",
      userEmail: "produccion@tubexcol.com",
      locationName: "Planta Extrusión",
      thirdPartyKey: "linea-extrusion-1",
      lotBarcode: null,
      saleCode: null,
      productionOrderCode: "OP-2026-0010",
      type: MovementType.CONSUMO_PRODUCCION,
      quantity: "70.000",
      referenceDoc: "OP-2026-0010",
      notes:
        "Consumo de carbonato de calcio micronizado para orden OP-2026-0010.",
      createdAt: offsetMinutes(finishedOrderBase, 1),
    },
    {
      id: "01960000-0000-7000-8000-000000000204",
      itemSku: "MP-EST-CAZN",
      userEmail: "produccion@tubexcol.com",
      locationName: "Planta Extrusión",
      thirdPartyKey: "linea-extrusion-1",
      lotBarcode: null,
      saleCode: null,
      productionOrderCode: "OP-2026-0010",
      type: MovementType.CONSUMO_PRODUCCION,
      quantity: "14.000",
      referenceDoc: "OP-2026-0010",
      notes: "Consumo de estabilizante térmico Ca-Zn para orden OP-2026-0010.",
      createdAt: offsetMinutes(finishedOrderBase, 2),
    },
    {
      id: "01960000-0000-7000-8000-000000000205",
      itemSku: "MP-CER-PAR",
      userEmail: "produccion@tubexcol.com",
      locationName: "Planta Extrusión",
      thirdPartyKey: "linea-extrusion-1",
      lotBarcode: null,
      saleCode: null,
      productionOrderCode: "OP-2026-0010",
      type: MovementType.CONSUMO_PRODUCCION,
      quantity: "6.000",
      referenceDoc: "OP-2026-0010",
      notes: "Consumo de cera parafínica industrial para orden OP-2026-0010.",
      createdAt: offsetMinutes(finishedOrderBase, 3),
    },
    {
      id: "01960000-0000-7000-8000-000000000206",
      itemSku: "TUB-SAN-3-6M",
      userEmail: "produccion@tubexcol.com",
      locationName: "Bodega Producto Terminado",
      thirdPartyKey: "linea-extrusion-1",
      lotBarcode: "LOT-SAN3-2026-0010",
      saleCode: null,
      productionOrderCode: "OP-2026-0010",
      type: MovementType.PRODUCCION_TERMINADA,
      quantity: "100.000",
      referenceDoc: "OP-2026-0010",
      notes:
        "Ingreso de 100 tubos sanitarios 3 pulgadas conformes en lote LOT-SAN3-2026-0010.",
      createdAt: offsetHours(finishedOrderBase, 6),
    },
    {
      id: "01960000-0000-7000-8000-000000000207",
      itemSku: "SCR-PVC-MOL",
      userEmail: "produccion@tubexcol.com",
      locationName: "Zona Scrap / Reproceso",
      thirdPartyKey: "linea-extrusion-1",
      lotBarcode: "LOT-SCR-2026-0010",
      saleCode: null,
      productionOrderCode: "OP-2026-0010",
      type: MovementType.SCRAP_GENERADO,
      quantity: "18.500",
      referenceDoc: "OP-2026-0010",
      notes:
        "Recortes de arranque y purga de cabezal molidos e ingresados como scrap reutilizable.",
      createdAt: offsetMinutes(offsetHours(finishedOrderBase, 6), 15),
    },
    {
      id: "01960000-0000-7000-8000-000000000208",
      itemSku: "TUB-SAN-3-6M",
      userEmail: "ventas@tubexcol.com",
      locationName: "Bodega Producto Terminado",
      thirdPartyKey: "constructora-sabana",
      lotBarcode: "LOT-SAN3-2026-0010",
      saleCode: null,
      productionOrderCode: null,
      type: MovementType.RESERVA_BLOQUEADA,
      quantity: "30.000",
      referenceDoc: "RES-2026-0001",
      notes:
        "Bloqueo comercial de 30 tubos sanitarios 3 pulgadas para obra de Constructora Sabana S.A.S.",
      createdAt: offsetDays(now, -1),
    },
    {
      id: "01960000-0000-7000-8000-000000000209",
      itemSku: "TUB-SAN-3-6M",
      userEmail: "logistica@tubexcol.com",
      locationName: "Zona Despachos",
      thirdPartyKey: "ferreteria-el-constructor",
      lotBarcode: "LOT-SAN3-2026-0010",
      saleCode: "VTA-2026-0001",
      productionOrderCode: null,
      type: MovementType.VENTA_SALIDA,
      quantity: "20.000",
      referenceDoc: "VTA-2026-0001",
      notes:
        "Despacho de 20 tubos sanitarios 3 pulgadas para Ferretería El Constructor (venta VTA-2026-0001).",
      createdAt: offsetHours(now, -20),
    },
  ];
}

function requireMapValue(
  map: ReadonlyMap<string, string>,
  key: string,
  entityName: string
): string {
  const value = map.get(key);
  if (!value) {
    throw new Error(`No se encontró ${entityName} para la clave "${key}".`);
  }
  return value;
}

interface StockUpdateResult {
  readonly newCurrentStock: Prisma.Decimal;
  readonly newReservedStock: Prisma.Decimal;
}

function computeStockTransition(
  currentStock: Prisma.Decimal,
  reservedStock: Prisma.Decimal,
  type: MovementType,
  quantity: Prisma.Decimal,
  sku: string,
  referenceDoc: string
): StockUpdateResult {
  const availableStock = currentStock.sub(reservedStock);

  switch (type) {
    case MovementType.ENTRADA_MP:
    case MovementType.PRODUCCION_TERMINADA:
    case MovementType.SCRAP_GENERADO:
    case MovementType.DEVOLUCION_CLIENTE:
    case MovementType.AJUSTE:
      return {
        newCurrentStock: currentStock.add(quantity),
        newReservedStock: reservedStock,
      };

    case MovementType.CONSUMO_PRODUCCION:
    case MovementType.VENTA_SALIDA: {
      if (availableStock.comparedTo(quantity) < 0) {
        throw new Error(
          `Stock disponible insuficiente en ${referenceDoc} para ${sku}: disponible=${availableStock.toFixed(3)}, solicitado=${quantity.toFixed(3)}.`
        );
      }
      return {
        newCurrentStock: currentStock.sub(quantity),
        newReservedStock: reservedStock,
      };
    }

    case MovementType.RESERVA_BLOQUEADA: {
      if (availableStock.comparedTo(quantity) < 0) {
        throw new Error(
          `Stock disponible insuficiente para reserva ${referenceDoc} en ${sku}: disponible=${availableStock.toFixed(3)}, solicitado=${quantity.toFixed(3)}.`
        );
      }
      return {
        newCurrentStock: currentStock,
        newReservedStock: reservedStock.add(quantity),
      };
    }

    case MovementType.LIBERACION_RESERVA: {
      if (reservedStock.comparedTo(quantity) < 0) {
        throw new Error(
          `Stock reservado insuficiente para liberación ${referenceDoc} en ${sku}: reservado=${reservedStock.toFixed(3)}, solicitado=${quantity.toFixed(3)}.`
        );
      }
      return {
        newCurrentStock: currentStock,
        newReservedStock: reservedStock.sub(quantity),
      };
    }
  }
}

async function seed(): Promise<void> {
  const now = new Date();
  const erpMovements = buildErpMovements(now);
  const passwordHash = await hash(SEED_PASSWORD_PLAINTEXT, BCRYPT_SALT_ROUNDS);

  // 1. Usuarios (8 roles: Superadmin, Gerencia y 6 roles operativos de planta)
  const userIdsByEmail = new Map<string, string>();
  for (const user of USERS) {
    const record = await prisma.user.upsert({
      where: { email: user.email },
      update: {
        name: user.name,
        role: user.role,
        active: true,
        isApproved: true,
        customPermissions: Prisma.DbNull,
        passwordHash,
      },
      create: {
        email: user.email,
        name: user.name,
        role: user.role,
        active: true,
        isApproved: true,
        customPermissions: Prisma.DbNull,
        passwordHash,
      },
      select: { id: true, email: true },
    });
    userIdsByEmail.set(record.email, record.id);
  }

  // 1b. Contrato / Licencia del sistema (inicializado en ACTIVO)
  const superadminId = requireMapValue(
    userIdsByEmail,
    "soporte@tubexcol.com",
    "Usuario Superadmin"
  );
  await prisma.systemContract.upsert({
    where: { code: "MAIN" },
    update: {
      status: ContractStatus.ACTIVO,
      expiresAt: offsetDays(now, 365),
      message:
        "Licencia corporativa Tubexcol S.A.S. activa con soporte técnico habilitado.",
      updatedById: superadminId,
    },
    create: {
      code: "MAIN",
      status: ContractStatus.ACTIVO,
      expiresAt: offsetDays(now, 365),
      message:
        "Licencia corporativa Tubexcol S.A.S. activa con soporte técnico habilitado.",
      updatedById: superadminId,
    },
  });

  // 2. Categorías (6 líneas Tubexcol + Accesorios/Soldaduras + Materias Primas)
  const categoryIdsBySlug = new Map<string, string>();
  for (const category of CATEGORIES) {
    const record = await prisma.category.upsert({
      where: { slug: category.slug },
      update: {
        name: category.name,
        description: category.description,
      },
      create: {
        name: category.name,
        slug: category.slug,
        description: category.description,
      },
      select: { id: true, slug: true },
    });
    categoryIdsBySlug.set(record.slug, record.id);
  }

  // 3. Ubicaciones / Bodegas de planta
  const locationIdsByName = new Map<string, string>();
  for (const location of LOCATIONS) {
    const record = await prisma.location.upsert({
      where: { name: location.name },
      update: {
        description: location.description,
      },
      create: {
        name: location.name,
        description: location.description,
      },
      select: { id: true, name: true },
    });
    locationIdsByName.set(record.name, record.id);
  }

  // 4. Terceros (clientes, proveedores y líneas internas)
  const thirdPartyIdsByKey = new Map<string, string>();
  for (const thirdParty of EXTERNAL_THIRD_PARTIES) {
    const record = await prisma.thirdParty.upsert({
      where: {
        documentNit_type: {
          documentNit: thirdParty.documentNit,
          type: thirdParty.type,
        },
      },
      update: {
        name: thirdParty.name,
        contactPhone: thirdParty.contactPhone,
      },
      create: {
        name: thirdParty.name,
        documentNit: thirdParty.documentNit,
        type: thirdParty.type,
        contactPhone: thirdParty.contactPhone,
      },
      select: { id: true },
    });
    thirdPartyIdsByKey.set(thirdParty.key, record.id);
  }

  const internalLine1 = await prisma.thirdParty.upsert({
    where: { id: INTERNAL_LINE_1_ID },
    update: {
      name: "Línea Extrusión 1",
      type: ThirdPartyType.PRODUCCION_INTERNA,
      documentNit: null,
      contactPhone: null,
    },
    create: {
      id: INTERNAL_LINE_1_ID,
      name: "Línea Extrusión 1",
      type: ThirdPartyType.PRODUCCION_INTERNA,
      documentNit: null,
      contactPhone: null,
    },
    select: { id: true },
  });
  thirdPartyIdsByKey.set("linea-extrusion-1", internalLine1.id);

  const internalLine2 = await prisma.thirdParty.upsert({
    where: { id: INTERNAL_LINE_2_ID },
    update: {
      name: "Línea Extrusión 2",
      type: ThirdPartyType.PRODUCCION_INTERNA,
      documentNit: null,
      contactPhone: null,
    },
    create: {
      id: INTERNAL_LINE_2_ID,
      name: "Línea Extrusión 2",
      type: ThirdPartyType.PRODUCCION_INTERNA,
      documentNit: null,
      contactPhone: null,
    },
    select: { id: true },
  });
  thirdPartyIdsByKey.set("linea-extrusion-2", internalLine2.id);

  // 5. Maestro unificado de Ítems (Materias Primas, Scrap y Productos Terminados)
  const itemIdsBySku = new Map<string, string>();
  for (const item of ITEMS) {
    const categoryId = requireMapValue(
      categoryIdsBySlug,
      item.categorySlug,
      "Categoría"
    );

    const record = await prisma.item.upsert({
      where: { sku: item.sku },
      update: {
        barcode: item.barcode,
        name: item.name,
        description: item.description,
        itemType: item.itemType,
        isCustomTube: item.isCustomTube ?? false,
        categoryId,
        unitType: item.unitType,
        diameter: item.diameter,
        lengthMeters: item.lengthMeters
          ? new Prisma.Decimal(item.lengthMeters)
          : null,
        minStock: new Prisma.Decimal(item.minStock),
        unitCost: new Prisma.Decimal(item.unitCostCop),
        active: true,
      },
      create: {
        sku: item.sku,
        barcode: item.barcode,
        name: item.name,
        description: item.description,
        itemType: item.itemType,
        isCustomTube: item.isCustomTube ?? false,
        categoryId,
        unitType: item.unitType,
        diameter: item.diameter,
        lengthMeters: item.lengthMeters
          ? new Prisma.Decimal(item.lengthMeters)
          : null,
        currentStock: new Prisma.Decimal(item.initialStockOnCreate),
        reservedStock: new Prisma.Decimal("0.000"),
        minStock: new Prisma.Decimal(item.minStock),
        unitCost: new Prisma.Decimal(item.unitCostCop),
        active: true,
      },
      select: { id: true, sku: true },
    });
    itemIdsBySku.set(record.sku, record.id);
  }

  // 6. Máquinas extrusoras (EXT-01 y EXT-02)
  const machineIdsByCode = new Map<string, string>();
  for (const machine of MACHINES) {
    const currentItemId = machine.currentItemSku
      ? requireMapValue(itemIdsBySku, machine.currentItemSku, "Ítem")
      : null;

    const record = await prisma.machine.upsert({
      where: { code: machine.code },
      update: {
        name: machine.name,
        currentItemId,
        active: true,
      },
      create: {
        code: machine.code,
        name: machine.name,
        currentItemId,
        active: true,
      },
      select: { id: true, code: true },
    });
    machineIdsByCode.set(record.code, record.id);
  }

  // 7. Recetas alternativas para Tubo Sanitario 3" x 6m (100% Virgen vs 15% Scrap)
  const recipeIdsByCode = new Map<string, string>();
  for (const recipe of RECIPES) {
    const outputItemId = requireMapValue(
      itemIdsBySku,
      recipe.outputItemSku,
      "Ítem producto terminado"
    );

    const record = await prisma.recipe.upsert({
      where: { code: recipe.code },
      update: {
        name: recipe.name,
        outputItemId,
        outputQuantity: new Prisma.Decimal(recipe.outputQuantity),
        active: true,
        notes: recipe.notes,
      },
      create: {
        code: recipe.code,
        name: recipe.name,
        outputItemId,
        outputQuantity: new Prisma.Decimal(recipe.outputQuantity),
        active: true,
        notes: recipe.notes,
      },
      select: { id: true, code: true },
    });
    recipeIdsByCode.set(record.code, record.id);

    for (const ingredient of recipe.ingredients) {
      const materialItemId = requireMapValue(
        itemIdsBySku,
        ingredient.materialSku,
        "Material de receta"
      );

      await prisma.recipeIngredient.upsert({
        where: {
          recipeId_materialItemId: {
            recipeId: record.id,
            materialItemId,
          },
        },
        update: {
          quantityRequired: new Prisma.Decimal(ingredient.quantityRequired),
        },
        create: {
          recipeId: record.id,
          materialItemId,
          quantityRequired: new Prisma.Decimal(ingredient.quantityRequired),
        },
      });
    }
  }

  // 8. Recepciones de Materia Prima (1 aprobada y 1 pendiente de Contabilidad)
  const bodegueroId = requireMapValue(
    userIdsByEmail,
    "bodega@tubexcol.com",
    "Usuario Bodeguero"
  );
  const logisticaId = requireMapValue(
    userIdsByEmail,
    "logistica@tubexcol.com",
    "Usuario Logística"
  );
  const contabilidadId = requireMapValue(
    userIdsByEmail,
    "contabilidad@tubexcol.com",
    "Usuario Contabilidad"
  );
  const produccionId = requireMapValue(
    userIdsByEmail,
    "produccion@tubexcol.com",
    "Usuario Producción"
  );
  const ventasId = requireMapValue(
    userIdsByEmail,
    "ventas@tubexcol.com",
    "Usuario Ventas"
  );

  await prisma.rawMaterialReceipt.upsert({
    where: { receiptCode: "RMR-2026-0001" },
    update: {
      itemId: requireMapValue(itemIdsBySku, "MP-RES-K67", "Ítem MP-RES-K67"),
      supplierId: requireMapValue(
        thirdPartyIdsByKey,
        "petroquimica-colombiana",
        "Proveedor Petroquímica"
      ),
      quantity: new Prisma.Decimal("5000.000"),
      unitCost: new Prisma.Decimal("5200.00"),
      status: ReceiptStatus.APROBADO_ALMACEN,
      receivedById: bodegueroId,
      validatedById: contabilidadId,
      createdAt: offsetDays(now, -5),
      notes:
        "5 big-bags de 1.000 kg de Resina PVC K-67 con certificado de análisis COA-88412.",
    },
    create: {
      receiptCode: "RMR-2026-0001",
      itemId: requireMapValue(itemIdsBySku, "MP-RES-K67", "Ítem MP-RES-K67"),
      supplierId: requireMapValue(
        thirdPartyIdsByKey,
        "petroquimica-colombiana",
        "Proveedor Petroquímica"
      ),
      quantity: new Prisma.Decimal("5000.000"),
      unitCost: new Prisma.Decimal("5200.00"),
      status: ReceiptStatus.APROBADO_ALMACEN,
      receivedById: bodegueroId,
      validatedById: contabilidadId,
      createdAt: offsetDays(now, -5),
      notes:
        "5 big-bags de 1.000 kg de Resina PVC K-67 con certificado de análisis COA-88412.",
    },
  });

  await prisma.rawMaterialReceipt.upsert({
    where: { receiptCode: "RMR-2026-0002" },
    update: {
      itemId: requireMapValue(itemIdsBySku, "MP-EST-CAZN", "Ítem MP-EST-CAZN"),
      supplierId: requireMapValue(
        thirdPartyIdsByKey,
        "quimicos-valle",
        "Proveedor Químicos del Valle"
      ),
      quantity: new Prisma.Decimal("250.000"),
      unitCost: new Prisma.Decimal("16400.00"),
      status: ReceiptStatus.PENDIENTE_CONTABILIDAD,
      receivedById: bodegueroId,
      validatedById: logisticaId,
      createdAt: offsetHours(now, -6),
      notes:
        "10 sacos x 25 kg de Estabilizante Ca-Zn validados físicamente por Logística; pendiente revisión de factura FV-9104.",
    },
    create: {
      receiptCode: "RMR-2026-0002",
      itemId: requireMapValue(itemIdsBySku, "MP-EST-CAZN", "Ítem MP-EST-CAZN"),
      supplierId: requireMapValue(
        thirdPartyIdsByKey,
        "quimicos-valle",
        "Proveedor Químicos del Valle"
      ),
      quantity: new Prisma.Decimal("250.000"),
      unitCost: new Prisma.Decimal("16400.00"),
      status: ReceiptStatus.PENDIENTE_CONTABILIDAD,
      receivedById: bodegueroId,
      validatedById: logisticaId,
      createdAt: offsetHours(now, -6),
      notes:
        "10 sacos x 25 kg de Estabilizante Ca-Zn validados físicamente por Logística; pendiente revisión de factura FV-9104.",
    },
  });

  // 9. Órdenes de Producción (1 finalizada con trazabilidad completa y 1 en curso en EXT-01)
  const productionOrderIdsByCode = new Map<string, string>();
  const tubSan3Id = requireMapValue(
    itemIdsBySku,
    "TUB-SAN-3-6M",
    "Ítem TUB-SAN-3-6M"
  );
  const ext01Id = requireMapValue(machineIdsByCode, "EXT-01", "Máquina EXT-01");

  const finishedOrder = await prisma.productionOrder.upsert({
    where: { orderCode: "OP-2026-0010" },
    update: {
      itemId: tubSan3Id,
      recipeId: requireMapValue(
        recipeIdsByCode,
        "REC-SAN3-V1",
        "Receta REC-SAN3-V1"
      ),
      machineId: ext01Id,
      targetQuantity: new Prisma.Decimal("100.000"),
      producedQuantity: new Prisma.Decimal("100.000"),
      scrapQuantityKg: new Prisma.Decimal("18.500"),
      status: ProductionOrderStatus.FINALIZADA,
      createdAt: offsetDays(now, -3),
      commitmentDate: offsetDays(now, -2),
      operatorId: produccionId,
      notes:
        "Corrida completada con fórmula 100% resina virgen; 100 tubos conformes aprobados por calidad.",
    },
    create: {
      orderCode: "OP-2026-0010",
      itemId: tubSan3Id,
      recipeId: requireMapValue(
        recipeIdsByCode,
        "REC-SAN3-V1",
        "Receta REC-SAN3-V1"
      ),
      machineId: ext01Id,
      targetQuantity: new Prisma.Decimal("100.000"),
      producedQuantity: new Prisma.Decimal("100.000"),
      scrapQuantityKg: new Prisma.Decimal("18.500"),
      status: ProductionOrderStatus.FINALIZADA,
      createdAt: offsetDays(now, -3),
      commitmentDate: offsetDays(now, -2),
      operatorId: produccionId,
      notes:
        "Corrida completada con fórmula 100% resina virgen; 100 tubos conformes aprobados por calidad.",
    },
    select: { id: true, orderCode: true },
  });
  productionOrderIdsByCode.set(finishedOrder.orderCode, finishedOrder.id);

  // Turno en curso: iniciado hace 2 horas con fecha compromiso en 4 horas
  const inProgressOrder = await prisma.productionOrder.upsert({
    where: { orderCode: "OP-2026-0011" },
    update: {
      itemId: tubSan3Id,
      recipeId: requireMapValue(
        recipeIdsByCode,
        "REC-SAN3-SC2",
        "Receta REC-SAN3-SC2"
      ),
      machineId: ext01Id,
      targetQuantity: new Prisma.Decimal("120.000"),
      producedQuantity: new Prisma.Decimal("45.000"),
      scrapQuantityKg: new Prisma.Decimal("4.200"),
      status: ProductionOrderStatus.EN_PROCESO,
      createdAt: offsetHours(now, -2),
      commitmentDate: offsetHours(now, 4),
      operatorId: produccionId,
      notes:
        "Orden activa en EXT-01 usando fórmula con 15% Scrap PVC molido para reposición de inventario.",
    },
    create: {
      orderCode: "OP-2026-0011",
      itemId: tubSan3Id,
      recipeId: requireMapValue(
        recipeIdsByCode,
        "REC-SAN3-SC2",
        "Receta REC-SAN3-SC2"
      ),
      machineId: ext01Id,
      targetQuantity: new Prisma.Decimal("120.000"),
      producedQuantity: new Prisma.Decimal("45.000"),
      scrapQuantityKg: new Prisma.Decimal("4.200"),
      status: ProductionOrderStatus.EN_PROCESO,
      createdAt: offsetHours(now, -2),
      commitmentDate: offsetHours(now, 4),
      operatorId: produccionId,
      notes:
        "Orden activa en EXT-01 usando fórmula con 15% Scrap PVC molido para reposición de inventario.",
    },
    select: { id: true, orderCode: true },
  });
  productionOrderIdsByCode.set(inProgressOrder.orderCode, inProgressOrder.id);

  // 10. Lotes físicos con código de barras (separación estricta de estados)
  const lotIdsByBarcode = new Map<string, string>();

  const mpLot = await prisma.inventoryLot.upsert({
    where: { lotBarcode: "LOT-MP-2026-0001" },
    update: {
      itemId: requireMapValue(itemIdsBySku, "MP-RES-K67", "Ítem MP-RES-K67"),
      productionOrderId: null,
      locationId: requireMapValue(
        locationIdsByName,
        "Almacén Materias Primas",
        "Ubicación Almacén MP"
      ),
      quantity: new Prisma.Decimal("4690.000"),
      status: LotStatus.EN_ALMACEN,
    },
    create: {
      lotBarcode: "LOT-MP-2026-0001",
      itemId: requireMapValue(itemIdsBySku, "MP-RES-K67", "Ítem MP-RES-K67"),
      productionOrderId: null,
      locationId: requireMapValue(
        locationIdsByName,
        "Almacén Materias Primas",
        "Ubicación Almacén MP"
      ),
      quantity: new Prisma.Decimal("4690.000"),
      status: LotStatus.EN_ALMACEN,
    },
    select: { id: true, lotBarcode: true },
  });
  lotIdsByBarcode.set(mpLot.lotBarcode, mpLot.id);

  const finishedWarehouseLot = await prisma.inventoryLot.upsert({
    where: { lotBarcode: "LOT-SAN3-2026-0010" },
    update: {
      itemId: tubSan3Id,
      productionOrderId: finishedOrder.id,
      locationId: requireMapValue(
        locationIdsByName,
        "Bodega Producto Terminado",
        "Ubicación Bodega PT"
      ),
      quantity: new Prisma.Decimal("80.000"),
      status: LotStatus.EN_ALMACEN,
    },
    create: {
      lotBarcode: "LOT-SAN3-2026-0010",
      itemId: tubSan3Id,
      productionOrderId: finishedOrder.id,
      locationId: requireMapValue(
        locationIdsByName,
        "Bodega Producto Terminado",
        "Ubicación Bodega PT"
      ),
      quantity: new Prisma.Decimal("80.000"),
      status: LotStatus.EN_ALMACEN,
    },
    select: { id: true, lotBarcode: true },
  });
  lotIdsByBarcode.set(finishedWarehouseLot.lotBarcode, finishedWarehouseLot.id);

  const scrapLot = await prisma.inventoryLot.upsert({
    where: { lotBarcode: "LOT-SCR-2026-0010" },
    update: {
      itemId: requireMapValue(itemIdsBySku, "SCR-PVC-MOL", "Ítem SCR-PVC-MOL"),
      productionOrderId: finishedOrder.id,
      locationId: requireMapValue(
        locationIdsByName,
        "Zona Scrap / Reproceso",
        "Ubicación Zona Scrap"
      ),
      quantity: new Prisma.Decimal("18.500"),
      status: LotStatus.DEFECTUOSO_REPROCESO,
    },
    create: {
      lotBarcode: "LOT-SCR-2026-0010",
      itemId: requireMapValue(itemIdsBySku, "SCR-PVC-MOL", "Ítem SCR-PVC-MOL"),
      productionOrderId: finishedOrder.id,
      locationId: requireMapValue(
        locationIdsByName,
        "Zona Scrap / Reproceso",
        "Ubicación Zona Scrap"
      ),
      quantity: new Prisma.Decimal("18.500"),
      status: LotStatus.DEFECTUOSO_REPROCESO,
    },
    select: { id: true, lotBarcode: true },
  });
  lotIdsByBarcode.set(scrapLot.lotBarcode, scrapLot.id);

  const inProductionLot = await prisma.inventoryLot.upsert({
    where: { lotBarcode: "LOT-SAN3-2026-0011" },
    update: {
      itemId: tubSan3Id,
      productionOrderId: inProgressOrder.id,
      locationId: requireMapValue(
        locationIdsByName,
        "Planta Extrusión",
        "Ubicación Planta Extrusión"
      ),
      quantity: new Prisma.Decimal("45.000"),
      status: LotStatus.EN_PRODUCCION,
      createdAt: offsetHours(now, -2),
    },
    create: {
      lotBarcode: "LOT-SAN3-2026-0011",
      itemId: tubSan3Id,
      productionOrderId: inProgressOrder.id,
      locationId: requireMapValue(
        locationIdsByName,
        "Planta Extrusión",
        "Ubicación Planta Extrusión"
      ),
      quantity: new Prisma.Decimal("45.000"),
      status: LotStatus.EN_PRODUCCION,
      createdAt: offsetHours(now, -2),
    },
    select: { id: true, lotBarcode: true },
  });
  lotIdsByBarcode.set(inProductionLot.lotBarcode, inProductionLot.id);

  // 11. Reserva bloqueada activa para Constructora Sabana S.A.S. (30 unidades)
  await prisma.stockReservation.upsert({
    where: { reservationCode: "RES-2026-0001" },
    update: {
      itemId: tubSan3Id,
      clientId: requireMapValue(
        thirdPartyIdsByKey,
        "constructora-sabana",
        "Cliente Constructora Sabana"
      ),
      quantity: new Prisma.Decimal("30.000"),
      status: ReservationStatus.ACTIVA_BLOQUEADA,
      createdAt: offsetDays(now, -1),
      commitmentDate: offsetDays(now, 2),
      createdById: ventasId,
      notes:
        "Stock bloqueado para entrega parcial proyecto Torres de la Sabana Fase II.",
    },
    create: {
      reservationCode: "RES-2026-0001",
      itemId: tubSan3Id,
      clientId: requireMapValue(
        thirdPartyIdsByKey,
        "constructora-sabana",
        "Cliente Constructora Sabana"
      ),
      quantity: new Prisma.Decimal("30.000"),
      status: ReservationStatus.ACTIVA_BLOQUEADA,
      createdAt: offsetDays(now, -1),
      commitmentDate: offsetDays(now, 2),
      createdById: ventasId,
      notes:
        "Stock bloqueado para entrega parcial proyecto Torres de la Sabana Fase II.",
    },
  });

  // 12. Orden de Venta VTA-2026-0001 lista para probar devoluciones ligadas por código
  const saleOrderIdsByCode = new Map<string, string>();
  const saleOrder = await prisma.saleOrder.upsert({
    where: { saleCode: "VTA-2026-0001" },
    update: {
      clientId: requireMapValue(
        thirdPartyIdsByKey,
        "ferreteria-el-constructor",
        "Cliente Ferretería El Constructor"
      ),
      status: SaleOrderStatus.ENTREGADO,
      createdAt: offsetDays(now, -2),
      commitmentDate: offsetDays(now, -1),
      createdById: ventasId,
      notes:
        "Venta despachada con remisión REM-2026-301; habilitada para pruebas de devolución parcial o total.",
    },
    create: {
      saleCode: "VTA-2026-0001",
      clientId: requireMapValue(
        thirdPartyIdsByKey,
        "ferreteria-el-constructor",
        "Cliente Ferretería El Constructor"
      ),
      status: SaleOrderStatus.ENTREGADO,
      createdAt: offsetDays(now, -2),
      commitmentDate: offsetDays(now, -1),
      createdById: ventasId,
      notes:
        "Venta despachada con remisión REM-2026-301; habilitada para pruebas de devolución parcial o total.",
    },
    select: { id: true, saleCode: true },
  });
  saleOrderIdsByCode.set(saleOrder.saleCode, saleOrder.id);

  await prisma.saleOrderItem.upsert({
    where: {
      saleOrderId_itemId: {
        saleOrderId: saleOrder.id,
        itemId: tubSan3Id,
      },
    },
    update: {
      quantitySold: new Prisma.Decimal("20.000"),
      unitPrice: new Prisma.Decimal("46900.00"),
    },
    create: {
      saleOrderId: saleOrder.id,
      itemId: tubSan3Id,
      quantitySold: new Prisma.Decimal("20.000"),
      quantityReturned: new Prisma.Decimal("0.000"),
      unitPrice: new Prisma.Decimal("46900.00"),
    },
  });

  // 13. Movimientos de Kardex inmutables e idempotentes en transacción atómica
  let insertedMovements = 0;
  for (const movement of erpMovements) {
    const itemId = requireMapValue(itemIdsBySku, movement.itemSku, "Ítem");
    const userId = requireMapValue(
      userIdsByEmail,
      movement.userEmail,
      "Usuario"
    );
    const locationId = requireMapValue(
      locationIdsByName,
      movement.locationName,
      "Ubicación"
    );
    const thirdPartyId = movement.thirdPartyKey
      ? requireMapValue(thirdPartyIdsByKey, movement.thirdPartyKey, "Tercero")
      : null;
    const lotId = movement.lotBarcode
      ? requireMapValue(lotIdsByBarcode, movement.lotBarcode, "Lote")
      : null;
    const saleOrderId = movement.saleCode
      ? requireMapValue(saleOrderIdsByCode, movement.saleCode, "Orden de Venta")
      : null;
    const productionOrderId = movement.productionOrderCode
      ? requireMapValue(
          productionOrderIdsByCode,
          movement.productionOrderCode,
          "Orden de Producción"
        )
      : null;

    const quantityDecimal = new Prisma.Decimal(movement.quantity);

    const created = await prisma.$transaction(async (tx) => {
      const existing = await tx.inventoryMovement.findUnique({
        where: { id: movement.id },
        select: { id: true },
      });

      if (existing) {
        return false;
      }

      const currentItem = await tx.item.findUniqueOrThrow({
        where: { id: itemId },
        select: { sku: true, currentStock: true, reservedStock: true },
      });

      const previousStock = currentItem.currentStock;
      const transition = computeStockTransition(
        currentItem.currentStock,
        currentItem.reservedStock,
        movement.type,
        quantityDecimal,
        currentItem.sku,
        movement.referenceDoc
      );

      await tx.inventoryMovement.create({
        data: {
          id: movement.id,
          itemId,
          userId,
          locationId,
          thirdPartyId,
          lotId,
          saleOrderId,
          productionOrderId,
          type: movement.type,
          quantity: quantityDecimal,
          previousStock,
          newStock: transition.newCurrentStock,
          referenceDoc: movement.referenceDoc,
          notes: movement.notes,
          createdAt: movement.createdAt,
        },
      });

      await tx.item.update({
        where: { id: itemId },
        data: {
          currentStock: transition.newCurrentStock,
          reservedStock: transition.newReservedStock,
        },
      });

      return true;
    });

    if (created) {
      insertedMovements += 1;
    }
  }

  // 14. Cotización comercial de ejemplo (COT-2026-0001) lista para convertir en venta
  const constructoraId = requireMapValue(
    thirdPartyIdsByKey,
    "constructora-sabana",
    "Cliente Constructora Sabana"
  );
  const tubSan4Id = requireMapValue(
    itemIdsBySku,
    "TUB-SAN-4-6M",
    "Ítem TUB-SAN-4-6M"
  );
  const tubPre2Id = requireMapValue(
    itemIdsBySku,
    "TUB-PRE-2-6M",
    "Ítem TUB-PRE-2-6M"
  );

  const seededQuotation = await prisma.quotation.upsert({
    where: { quotationCode: "COT-2026-0001" },
    update: {
      clientId: constructoraId,
      createdAt: offsetDays(now, -1),
      validUntil: offsetDays(now, 15),
      notes:
        "Cotización formal para suministro de tubería sanitaria y presión — Proyecto Torres de la Sabana Fase III.",
    },
    create: {
      quotationCode: "COT-2026-0001",
      clientId: constructoraId,
      createdAt: offsetDays(now, -1),
      validUntil: offsetDays(now, 15),
      status: QuotationStatus.APROBADA,
      createdById: ventasId,
      notes:
        "Cotización formal para suministro de tubería sanitaria y presión — Proyecto Torres de la Sabana Fase III.",
    },
    select: { id: true, quotationCode: true },
  });

  await prisma.quotationItem.upsert({
    where: {
      quotationId_itemId: {
        quotationId: seededQuotation.id,
        itemId: tubSan4Id,
      },
    },
    update: {
      quantity: new Prisma.Decimal("60.000"),
      unitPrice: new Prisma.Decimal("62500.00"),
    },
    create: {
      quotationId: seededQuotation.id,
      itemId: tubSan4Id,
      quantity: new Prisma.Decimal("60.000"),
      unitPrice: new Prisma.Decimal("62500.00"),
    },
  });

  await prisma.quotationItem.upsert({
    where: {
      quotationId_itemId: {
        quotationId: seededQuotation.id,
        itemId: tubPre2Id,
      },
    },
    update: {
      quantity: new Prisma.Decimal("40.000"),
      unitPrice: new Prisma.Decimal("51900.00"),
    },
    create: {
      quotationId: seededQuotation.id,
      itemId: tubPre2Id,
      quantity: new Prisma.Decimal("40.000"),
      unitPrice: new Prisma.Decimal("51900.00"),
    },
  });

  // 15. Control de Calidad NTC (QC-2026-0001) sobre lote LOT-SAN3-2026-0010 / OP-2026-0010
  await prisma.qualityInspection.upsert({
    where: { inspectionCode: "QC-2026-0001" },
    update: {
      lotId: finishedWarehouseLot.id,
      productionOrderId: finishedOrder.id,
      outerDiameterMm: new Prisma.Decimal("88.90"),
      wallThicknessMm: new Prisma.Decimal("3.20"),
      weightPerMeterKg: new Prisma.Decimal("0.667"),
      pressureTestPassed: true,
      verdict: QualityVerdict.APROBADO,
      inspectorId: produccionId,
      inspectedAt: offsetDays(now, -2),
      notes:
        "Cumple norma NTC 1087: diámetro exterior, espesor mínimo de pared y prueba de aplastamiento conformes.",
    },
    create: {
      inspectionCode: "QC-2026-0001",
      lotId: finishedWarehouseLot.id,
      productionOrderId: finishedOrder.id,
      outerDiameterMm: new Prisma.Decimal("88.90"),
      wallThicknessMm: new Prisma.Decimal("3.20"),
      weightPerMeterKg: new Prisma.Decimal("0.667"),
      pressureTestPassed: true,
      verdict: QualityVerdict.APROBADO,
      inspectorId: produccionId,
      inspectedAt: offsetDays(now, -2),
      notes:
        "Cumple norma NTC 1087: diámetro exterior, espesor mínimo de pared y prueba de aplastamiento conformes.",
    },
  });

  // 16. Mantenimiento Preventivo en Extrusoras (EXT-01 completado y EXT-02 programado)
  const ext02Id = requireMapValue(machineIdsByCode, "EXT-02", "Máquina EXT-02");
  const ext01MaintenanceStart = offsetDays(now, -6);

  await prisma.machineMaintenanceLog.upsert({
    where: { id: "01960000-0000-7000-8000-000000000301" },
    update: {
      machineId: ext01Id,
      type: MaintenanceType.PREVENTIVO,
      machineHours: new Prisma.Decimal("1420.0"),
      description:
        "Cambio de resistencias de calentamiento zona 3, limpieza de cabezal y calibración de halador.",
      technicianName: "Ing. Mauricio Rojas",
      status: MaintenanceStatus.COMPLETADO,
      scheduledAt: ext01MaintenanceStart,
      completedAt: offsetHours(ext01MaintenanceStart, 4),
      recordedById: produccionId,
    },
    create: {
      id: "01960000-0000-7000-8000-000000000301",
      machineId: ext01Id,
      type: MaintenanceType.PREVENTIVO,
      machineHours: new Prisma.Decimal("1420.0"),
      description:
        "Cambio de resistencias de calentamiento zona 3, limpieza de cabezal y calibración de halador.",
      technicianName: "Ing. Mauricio Rojas",
      status: MaintenanceStatus.COMPLETADO,
      scheduledAt: ext01MaintenanceStart,
      completedAt: offsetHours(ext01MaintenanceStart, 4),
      recordedById: produccionId,
    },
  });

  await prisma.machineMaintenanceLog.upsert({
    where: { id: "01960000-0000-7000-8000-000000000302" },
    update: {
      machineId: ext02Id,
      type: MaintenanceType.PREVENTIVO,
      machineHours: new Prisma.Decimal("1985.5"),
      description:
        "Mantenimiento preventivo 2.000 h: cambio de aceite de caja reductora, inspección de husillos y sensores térmicos.",
      technicianName: "Ing. Mauricio Rojas",
      status: MaintenanceStatus.PROGRAMADO,
      scheduledAt: offsetDays(now, 5),
      completedAt: null,
      recordedById: produccionId,
    },
    create: {
      id: "01960000-0000-7000-8000-000000000302",
      machineId: ext02Id,
      type: MaintenanceType.PREVENTIVO,
      machineHours: new Prisma.Decimal("1985.5"),
      description:
        "Mantenimiento preventivo 2.000 h: cambio de aceite de caja reductora, inspección de husillos y sensores térmicos.",
      technicianName: "Ing. Mauricio Rojas",
      status: MaintenanceStatus.PROGRAMADO,
      scheduledAt: offsetDays(now, 5),
      completedAt: null,
      recordedById: produccionId,
    },
  });

  // 17. Cola inicial del Puente World Office (1 sincronizado y 2 pendientes)
  await prisma.worldOfficeSyncRecord.upsert({
    where: { id: "01960000-0000-7000-8000-000000000401" },
    update: {
      syncedAt: offsetDays(now, -5),
    },
    create: {
      id: "01960000-0000-7000-8000-000000000401",
      documentType: WorldOfficeDocType.COMPRA_MP,
      referenceCode: "RMR-2026-0001",
      status: WorldOfficeSyncStatus.SINCRONIZADO,
      externalDocNumber: "WO-CMP-RMR-2026-0001",
      syncedAt: offsetDays(now, -5),
      payload: {
        documentType: "COMPRA_MP",
        receiptCode: "RMR-2026-0001",
        supplierNit: "890400215-1",
        supplierName: "Petroquímica Colombiana S.A.",
        itemSku: "MP-RES-K67",
        itemName: "Resina PVC Suspensión K-67",
        quantity: "5000.000",
        unitCostCop: "5200.00",
        totalCop: "26000000.00",
        lotBarcode: "LOT-MP-2026-0001",
      },
    },
  });

  await prisma.worldOfficeSyncRecord.upsert({
    where: { id: "01960000-0000-7000-8000-000000000402" },
    update: {},
    create: {
      id: "01960000-0000-7000-8000-000000000402",
      documentType: WorldOfficeDocType.PRODUCCION,
      referenceCode: "OP-2026-0010",
      status: WorldOfficeSyncStatus.PENDIENTE,
      payload: {
        documentType: "PRODUCCION",
        orderCode: "OP-2026-0010",
        machineCode: "EXT-01",
        itemSku: "TUB-SAN-3-6M",
        itemName: 'Tubo PVC Sanitario 3" x 6m (NTC 1087)',
        producedQuantity: "100.000",
        scrapQuantityKg: "18.500",
        finishedLotBarcode: "LOT-SAN3-2026-0010",
        scrapLotBarcode: "LOT-SCR-2026-0010",
      },
    },
  });

  await prisma.worldOfficeSyncRecord.upsert({
    where: { id: "01960000-0000-7000-8000-000000000403" },
    update: {},
    create: {
      id: "01960000-0000-7000-8000-000000000403",
      documentType: WorldOfficeDocType.VENTA,
      referenceCode: "VTA-2026-0001",
      status: WorldOfficeSyncStatus.PENDIENTE,
      payload: {
        documentType: "VENTA",
        saleCode: "VTA-2026-0001",
        clientNit: "901124890-7",
        clientName: "Ferretería El Constructor",
        totalCop: "938000.00",
        items: [
          {
            sku: "TUB-SAN-3-6M",
            quantitySold: "20.000",
            unitPriceCop: "46900.00",
            lineTotalCop: "938000.00",
          },
        ],
      },
    },
  });

  // Verificación de consistencia de reserva activa vs reservedStock en Item
  const tubSan3Summary = await prisma.item.findUniqueOrThrow({
    where: { sku: "TUB-SAN-3-6M" },
    select: { currentStock: true, reservedStock: true },
  });

  console.info(
    `Seed ERP Tubexcol completado: ${USERS.length} usuarios, ${CATEGORIES.length} categorías, ${LOCATIONS.length} ubicaciones, ${EXTERNAL_THIRD_PARTIES.length + 2} terceros, ${ITEMS.length} ítems, ${MACHINES.length} máquinas, ${RECIPES.length} recetas, 2 recepciones MP, 2 órdenes de producción, 4 lotes, 1 reserva activa (TUB-SAN-3-6M stock=${tubSan3Summary.currentStock.toFixed(3)}, reservado=${tubSan3Summary.reservedStock.toFixed(3)}), 1 venta (VTA-2026-0001), 1 cotización (COT-2026-0001), 1 inspección NTC (QC-2026-0001), 2 mantenimientos (EXT-01/EXT-02), 3 registros World Office, ${insertedMovements}/${erpMovements.length} movimientos de Kardex insertados.`
  );
}

seed()
  .catch((error: unknown) => {
    console.error("Error ejecutando prisma/seed.ts:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

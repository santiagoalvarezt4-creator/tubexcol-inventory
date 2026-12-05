import "dotenv/config";
import { hash } from "bcryptjs";
import {
  MovementType,
  Prisma,
  Role,
  ThirdPartyType,
  UnitType,
} from "../src/generated/prisma/client";
import { prisma } from "../src/lib/prisma";

const SEED_PASSWORD_PLAINTEXT = "Tubexcol2026*";
const BCRYPT_SALT_ROUNDS = 10;

// UUIDs determinísticos para registros sin clave natural única (producción interna y Kardex semilla)
const INTERNAL_PRODUCTION_ID = "01950000-0000-7000-8000-000000000004";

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

interface SeedProduct {
  readonly sku: string;
  readonly name: string;
  readonly description: string;
  readonly categorySlug: string;
  readonly unitType: UnitType;
  readonly diameter: string | null;
  /** Stock inicial al crear el producto cuando no se construye desde movimientos semilla. */
  readonly initialStockOnCreate: number;
  readonly minStock: number;
  readonly unitCostCop: string;
}

interface SeedMovement {
  readonly id: string;
  readonly productSku: string;
  readonly userEmail: string;
  readonly locationName: string;
  readonly thirdPartyKey: string;
  readonly type: MovementType;
  readonly quantity: number;
  readonly referenceDoc: string;
  readonly notes: string;
  readonly createdAt: Date;
}

const USERS: readonly SeedUser[] = [
  {
    email: "admin@tubexcol.com",
    name: "Carlos Andrés Mejía (Gerencia)",
    role: Role.ADMIN,
  },
  {
    email: "bodega@tubexcol.com",
    name: "Jorge Iván Ramírez (Jefe de Almacén)",
    role: Role.BODEGUERO,
  },
  {
    email: "ventas@tubexcol.com",
    name: "Laura Sofía Gómez (Asesor Comercial)",
    role: Role.VENTAS,
  },
];

/**
 * Portafolio oficial de Tubexcol (tubexcol.com): 6 líneas de tubería + accesorios y soldaduras.
 */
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
];

/** Categorías de versiones anteriores del seed; se eliminan solo si ya no tienen productos. */
const OBSOLETE_CATEGORY_SLUGS: readonly string[] = [
  "tuberia-sanitaria",
  "tuberia-presion",
  "tuberia-conduit-electrica",
  "accesorios-pvc",
  "soldaduras-limpiadores",
];

const LOCATIONS: readonly SeedLocation[] = [
  {
    name: "Bodega Principal",
    description:
      "Almacén cubierto principal para accesorios, químicos, soldaduras y tubería de diámetro menor.",
  },
  {
    name: "Patio Tubería Pesada",
    description:
      'Patio exterior techado para almacenamiento en estibas de tubería PVC de 2" a 4" en tramos de 6 metros.',
  },
  {
    name: "Zona de Merma/Reproceso",
    description:
      "Área controlada de cuarentena para producto no conforme, averías de patio y material destinado a molino de reproceso.",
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
];

const PRODUCTS: readonly SeedProduct[] = [
  {
    sku: "TUB-SAN-4-6M",
    name: 'Tubo PVC Sanitario 4" x 6m (NTC 1087)',
    description:
      "Tubería PVC sanitaria color amarillo/crema de 4 pulgadas, longitud 6 metros, unión campana soldada.",
    categorySlug: "tuberia-sanitaria-aguas-lluvias",
    unitType: UnitType.UNIDAD_6M,
    diameter: '4"',
    // Stock final 75 construido desde M1 (+120) y M2 (-45)
    initialStockOnCreate: 0,
    minStock: 50,
    unitCostCop: "48500.00",
  },
  {
    sku: "TUB-SAN-3-6M",
    name: 'Tubo PVC Sanitario 3" x 6m (NTC 1087)',
    description:
      "Tubería PVC sanitaria de 3 pulgadas, longitud 6 metros, para bajantes y desagües residenciales.",
    categorySlug: "tuberia-sanitaria-aguas-lluvias",
    unitType: UnitType.UNIDAD_6M,
    diameter: '3"',
    // Stock final 28 (BAJO STOCK vs minStock 40) construido desde M3 (+40) y M4 (-12 MERMA)
    initialStockOnCreate: 0,
    minStock: 40,
    unitCostCop: "34200.00",
  },
  {
    sku: "TUB-SAN-2-6M",
    name: 'Tubo PVC Sanitario 2" x 6m (NTC 1087)',
    description:
      "Tubería PVC sanitaria de 2 pulgadas, longitud 6 metros, para ramales de ventilación y lavamanos.",
    categorySlug: "tuberia-sanitaria-aguas-lluvias",
    unitType: UnitType.UNIDAD_6M,
    diameter: '2"',
    initialStockOnCreate: 95,
    minStock: 60,
    unitCostCop: "21800.00",
  },
  {
    sku: "TUB-PRE-12-6M",
    name: 'Tubo PVC Presión RDE 9 1/2" x 6m (NTC 382)',
    description:
      "Tubería PVC blanca de alta presión RDE 9 (500 PSI) de 1/2 pulgada, longitud 6 metros, apta para agua potable.",
    categorySlug: "pvc-presion",
    unitType: UnitType.UNIDAD_6M,
    diameter: '1/2"',
    // Stock final 150 construido desde M5 (+200), M6 (-60) y M7 (+10 DEVOLUCION)
    initialStockOnCreate: 0,
    minStock: 100,
    unitCostCop: "12900.00",
  },
  {
    sku: "TUB-PRE-2-6M",
    name: 'Tubo PVC Presión RDE 21 2" x 6m (NTC 382)',
    description:
      "Tubería PVC presión RDE 21 (200 PSI) de 2 pulgadas, longitud 6 metros, para redes hidráulicas y riego.",
    categorySlug: "pvc-presion",
    unitType: UnitType.UNIDAD_6M,
    diameter: '2"',
    initialStockOnCreate: 62,
    minStock: 45,
    unitCostCop: "38900.00",
  },
  {
    sku: "TUB-CON-12-ML",
    name: 'Tubería Conduit PVC Pesada 1/2" (NTC 979)',
    description:
      "Tubería conduit PVC verde/gris tipo pesado de 1/2 pulgada vendida por metro lineal para instalaciones eléctricas RETIE.",
    categorySlug: "tuberia-pvc-conduit",
    unitType: UnitType.METRO_LINEAL,
    diameter: '1/2"',
    // Stock 180 (BAJO STOCK vs minStock 300)
    initialStockOnCreate: 180,
    minStock: 300,
    unitCostCop: "3650.00",
  },
  {
    sku: "ACC-COD-4-90",
    name: 'Codo PVC Sanitario 90° x 4" (NTC 1341)',
    description:
      "Accesorio codo sanitario 90 grados campana-campana de 4 pulgadas en PVC rígido.",
    categorySlug: "accesorios-soldaduras-pvc",
    unitType: UnitType.PIEZA,
    diameter: '4"',
    initialStockOnCreate: 145,
    minStock: 80,
    unitCostCop: "9400.00",
  },
  {
    sku: "ACC-TEE-2-PRE",
    name: 'Tee PVC Presión Lisa 2" (NTC 1339)',
    description:
      "Accesorio tee lisa para tubería PVC de presión de 2 pulgadas, unión por soldadura solvente.",
    categorySlug: "accesorios-soldaduras-pvc",
    unitType: UnitType.PIEZA,
    diameter: '2"',
    initialStockOnCreate: 120,
    minStock: 100,
    unitCostCop: "6800.00",
  },
  {
    sku: "SOL-PVC-1G",
    name: "Soldadura Líquida PVC Alta Presión x 1 Galón",
    description:
      "Cemento solvente de viscosidad media-alta para tubería PVC presión y sanitaria hasta 6 pulgadas.",
    categorySlug: "accesorios-soldaduras-pvc",
    unitType: UnitType.GALON,
    diameter: null,
    // Stock final 14 (BAJO STOCK vs minStock 20) construido desde M8 (+14)
    initialStockOnCreate: 0,
    minStock: 20,
    unitCostCop: "118500.00",
  },
  {
    sku: "LIM-PVC-1G",
    name: "Limpiador Removedor PVC Industrial x 1 Galón",
    description:
      "Limpiador químico preparador de superficies para remoción de grasas e impurezas antes de soldar PVC.",
    categorySlug: "accesorios-soldaduras-pvc",
    unitType: UnitType.GALON,
    diameter: null,
    initialStockOnCreate: 32,
    minStock: 15,
    unitCostCop: "64000.00",
  },
];

const MOVEMENTS: readonly SeedMovement[] = [
  {
    id: "01950000-0000-7000-8000-000000000101",
    productSku: "TUB-SAN-4-6M",
    userEmail: "bodega@tubexcol.com",
    locationName: "Patio Tubería Pesada",
    thirdPartyKey: "linea-extrusion-1",
    type: MovementType.ENTRADA,
    quantity: 120,
    referenceDoc: "OP-2026-001",
    notes: "Ingreso de lote de producción Línea Extrusión 1 turno diurno.",
    createdAt: new Date("2026-11-26T08:30:00-05:00"),
  },
  {
    id: "01950000-0000-7000-8000-000000000102",
    productSku: "TUB-SAN-4-6M",
    userEmail: "bodega@tubexcol.com",
    locationName: "Patio Tubería Pesada",
    thirdPartyKey: "constructora-sabana",
    type: MovementType.SALIDA,
    quantity: 45,
    referenceDoc: "REM-2026-101",
    notes: "Despacho a obra Parque Residencial Sabana Norte.",
    createdAt: new Date("2026-11-27T14:15:00-05:00"),
  },
  {
    id: "01950000-0000-7000-8000-000000000103",
    productSku: "TUB-SAN-3-6M",
    userEmail: "bodega@tubexcol.com",
    locationName: "Patio Tubería Pesada",
    thirdPartyKey: "linea-extrusion-1",
    type: MovementType.ENTRADA,
    quantity: 40,
    referenceDoc: "OP-2026-002",
    notes: "Ingreso de lote sanitario 3 pulgadas terminado y rotulado.",
    createdAt: new Date("2026-11-28T09:00:00-05:00"),
  },
  {
    id: "01950000-0000-7000-8000-000000000104",
    productSku: "TUB-SAN-3-6M",
    userEmail: "admin@tubexcol.com",
    locationName: "Zona de Merma/Reproceso",
    thirdPartyKey: "linea-extrusion-1",
    type: MovementType.MERMA,
    quantity: 12,
    referenceDoc: "REP-2026-004",
    notes:
      "Baja por deformación en campana durante enfriamiento; enviado a molino de reproceso.",
    createdAt: new Date("2026-11-29T16:40:00-05:00"),
  },
  {
    id: "01950000-0000-7000-8000-000000000105",
    productSku: "TUB-PRE-12-6M",
    userEmail: "bodega@tubexcol.com",
    locationName: "Bodega Principal",
    thirdPartyKey: "linea-extrusion-1",
    type: MovementType.ENTRADA,
    quantity: 200,
    referenceDoc: "OP-2026-003",
    notes:
      'Ingreso de tubería presión RDE 9 1/2" aprobada por control de calidad.',
    createdAt: new Date("2026-11-30T10:20:00-05:00"),
  },
  {
    id: "01950000-0000-7000-8000-000000000106",
    productSku: "TUB-PRE-12-6M",
    userEmail: "bodega@tubexcol.com",
    locationName: "Bodega Principal",
    thirdPartyKey: "ferreteria-el-constructor",
    type: MovementType.SALIDA,
    quantity: 60,
    referenceDoc: "FAC-2026-205",
    notes: "Despacho de pedido mayorista a Ferretería El Constructor.",
    createdAt: new Date("2026-12-01T11:10:00-05:00"),
  },
  {
    id: "01950000-0000-7000-8000-000000000107",
    productSku: "TUB-PRE-12-6M",
    userEmail: "bodega@tubexcol.com",
    locationName: "Bodega Principal",
    thirdPartyKey: "ferreteria-el-constructor",
    type: MovementType.DEVOLUCION,
    quantity: 10,
    referenceDoc: "DEV-2026-012",
    notes:
      "Devolución parcial por sobrante de pedido; unidades inspeccionadas en óptimas condiciones.",
    createdAt: new Date("2026-12-02T15:05:00-05:00"),
  },
  {
    id: "01950000-0000-7000-8000-000000000108",
    productSku: "SOL-PVC-1G",
    userEmail: "admin@tubexcol.com",
    locationName: "Bodega Principal",
    thirdPartyKey: "petroquimica-colombiana",
    type: MovementType.ENTRADA,
    quantity: 14,
    referenceDoc: "OC-2026-088",
    notes:
      "Ingreso parcial de compra de soldadura líquida PVC; pendiente saldo del proveedor.",
    createdAt: new Date("2026-12-03T09:45:00-05:00"),
  },
];

function computeNextStock(
  previousStock: number,
  type: MovementType,
  quantity: number
): number {
  switch (type) {
    case MovementType.ENTRADA:
    case MovementType.DEVOLUCION:
      return previousStock + quantity;
    case MovementType.SALIDA:
    case MovementType.MERMA:
      return previousStock - quantity;
    case MovementType.AJUSTE:
      return previousStock + quantity;
  }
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

async function seed(): Promise<void> {
  const passwordHash = await hash(SEED_PASSWORD_PLAINTEXT, BCRYPT_SALT_ROUNDS);

  // 1. Usuarios
  const userIdsByEmail = new Map<string, string>();
  for (const user of USERS) {
    const record = await prisma.user.upsert({
      where: { email: user.email },
      update: {
        name: user.name,
        role: user.role,
        active: true,
        passwordHash,
      },
      create: {
        email: user.email,
        name: user.name,
        role: user.role,
        active: true,
        passwordHash,
      },
      select: { id: true, email: true },
    });
    userIdsByEmail.set(record.email, record.id);
  }

  // 2. Categorías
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

  // 3. Ubicaciones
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

  // 4. Terceros (clientes, proveedor y producción interna)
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

  const internalProduction = await prisma.thirdParty.upsert({
    where: { id: INTERNAL_PRODUCTION_ID },
    update: {
      name: "Línea Extrusión 1",
      type: ThirdPartyType.PRODUCCION_INTERNA,
      documentNit: null,
      contactPhone: null,
    },
    create: {
      id: INTERNAL_PRODUCTION_ID,
      name: "Línea Extrusión 1",
      type: ThirdPartyType.PRODUCCION_INTERNA,
      documentNit: null,
      contactPhone: null,
    },
    select: { id: true },
  });
  thirdPartyIdsByKey.set("linea-extrusion-1", internalProduction.id);

  // 5. Productos PVC
  const productIdsBySku = new Map<string, string>();
  for (const product of PRODUCTS) {
    const categoryId = requireMapValue(
      categoryIdsBySlug,
      product.categorySlug,
      "Categoría"
    );
    const record = await prisma.product.upsert({
      where: { sku: product.sku },
      update: {
        name: product.name,
        description: product.description,
        categoryId,
        unitType: product.unitType,
        diameter: product.diameter,
        minStock: product.minStock,
        unitCost: new Prisma.Decimal(product.unitCostCop),
        active: true,
      },
      create: {
        sku: product.sku,
        name: product.name,
        description: product.description,
        categoryId,
        unitType: product.unitType,
        diameter: product.diameter,
        currentStock: product.initialStockOnCreate,
        minStock: product.minStock,
        unitCost: new Prisma.Decimal(product.unitCostCop),
        active: true,
      },
      select: { id: true, sku: true },
    });
    productIdsBySku.set(record.sku, record.id);
  }

  // 5b. Limpieza de categorías obsoletas (solo si quedaron sin productos asociados)
  const removedCategories = await prisma.category.deleteMany({
    where: {
      slug: { in: [...OBSOLETE_CATEGORY_SLUGS] },
      products: { none: {} },
    },
  });

  // 6. Movimientos iniciales de Kardex (inmutables e idempotentes, en transacción atómica)
  let createdMovementsCount = 0;
  for (const movement of MOVEMENTS) {
    const productId = requireMapValue(
      productIdsBySku,
      movement.productSku,
      "Producto"
    );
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
    const thirdPartyId = requireMapValue(
      thirdPartyIdsByKey,
      movement.thirdPartyKey,
      "Tercero"
    );

    const inserted = await prisma.$transaction(async (tx) => {
      const existingMovement = await tx.inventoryMovement.findUnique({
        where: { id: movement.id },
        select: { id: true },
      });

      if (existingMovement) {
        return false;
      }

      const currentProduct = await tx.product.findUniqueOrThrow({
        where: { id: productId },
        select: { currentStock: true, sku: true },
      });

      const previousStock = currentProduct.currentStock;
      const newStock = computeNextStock(
        previousStock,
        movement.type,
        movement.quantity
      );

      if (newStock < 0) {
        throw new Error(
          `El movimiento semilla ${movement.referenceDoc} dejaría stock negativo para ${currentProduct.sku} (${previousStock} -> ${newStock}).`
        );
      }

      await tx.inventoryMovement.create({
        data: {
          id: movement.id,
          productId,
          userId,
          locationId,
          thirdPartyId,
          type: movement.type,
          quantity: movement.quantity,
          previousStock,
          newStock,
          referenceDoc: movement.referenceDoc,
          notes: movement.notes,
          createdAt: movement.createdAt,
        },
      });

      await tx.product.update({
        where: { id: productId },
        data: { currentStock: newStock },
      });

      return true;
    });

    if (inserted) {
      createdMovementsCount += 1;
    }
  }

  console.info(
    `Seed Tubexcol completado: ${USERS.length} usuarios, ${CATEGORIES.length} categorías, ${LOCATIONS.length} ubicaciones, ${EXTERNAL_THIRD_PARTIES.length + 1} terceros, ${PRODUCTS.length} productos, ${createdMovementsCount}/${MOVEMENTS.length} movimientos de Kardex insertados, ${removedCategories.count} categorías obsoletas eliminadas.`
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

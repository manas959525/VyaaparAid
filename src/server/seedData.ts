import { calculateGSTBreakdown, calculateSaleTotals, toPaise } from '../shared/finance.ts';
import type {
  ActivityLog,
  CashbookEntry,
  Customer,
  CustomerCreditEntry,
  Expense,
  InventoryMovement,
  Product,
  PurchaseOrder,
  Reminder,
  Sale,
  SaleItem,
  StoreState,
  Supplier,
  TaxRecord,
} from '../shared/types.ts';

function daysAgoISO(daysAgo: number, hour = 11, minute = 30): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

function daysFromNowDate(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function createStarterKiranaSeed(): StoreState {
  const suppliers: Supplier[] = [
    {
      id: 'sup-1',
      name: 'Mahalaxmi Wholesale Mandi (Demo)',
      category: 'Grains, Pulses & Sugar',
      city: 'Azadpur Mandi, Delhi',
      phone: '+91 98110 44210',
      leadTimeDays: 1,
      minOrderPaise: toPaise(2500),
      rating: 4.8,
      reliabilityPercent: 97,
      isDemoMarketplace: true,
      catalogProductIds: [],
    },
    {
      id: 'sup-2',
      name: 'Annapurna Edible Oils & Spices (Demo)',
      category: 'Oils, Ghee & Masala',
      city: 'Khari Baoli, Delhi',
      phone: '+91 98112 77341',
      leadTimeDays: 2,
      minOrderPaise: toPaise(3000),
      rating: 4.7,
      reliabilityPercent: 95,
      isDemoMarketplace: true,
      catalogProductIds: [],
    },
    {
      id: 'sup-3',
      name: 'Bharat FMCG Distributors (Demo)',
      category: 'Biscuits, Snacks & Personal Care',
      city: 'Okhla Phase II, Delhi',
      phone: '+91 98714 22890',
      leadTimeDays: 1,
      minOrderPaise: toPaise(1500),
      rating: 4.9,
      reliabilityPercent: 98,
      isDemoMarketplace: true,
      catalogProductIds: [],
    },
    {
      id: 'sup-4',
      name: 'Kisan Fresh Dairy & Beverages (Demo)',
      category: 'Dairy, Bread & Cold Drinks',
      city: 'Noida Sector 63',
      phone: '+91 99103 65112',
      leadTimeDays: 1,
      minOrderPaise: toPaise(1000),
      rating: 4.6,
      reliabilityPercent: 94,
      isDemoMarketplace: true,
      catalogProductIds: [],
    },
    {
      id: 'sup-5',
      name: 'Shakti Home & Cleaning Supplies (Demo)',
      category: 'Detergents & Household',
      city: 'Sadar Bazar, Delhi',
      phone: '+91 98995 19034',
      leadTimeDays: 3,
      minOrderPaise: toPaise(2000),
      rating: 4.5,
      reliabilityPercent: 91,
      isDemoMarketplace: true,
      catalogProductIds: [],
    },
  ];

  // 50 authentic Indian kirana grocery products
  const rawProducts: Array<{
    name: string;
    hindiAliases: string[];
    category: string;
    brand: string;
    purchaseRs: number;
    sellingRs: number;
    gst: number;
    qty: number;
    unit: string;
    supIdx: number;
    min: number;
    expDays: number;
  }> = [
    { name: 'Basmati Rice (India Gate)', hindiAliases: ['चावल', 'chawal', 'rice', 'basmati'], category: 'Grains & Rice', brand: 'India Gate', purchaseRs: 92, sellingRs: 112, gst: 5, qty: 48, unit: 'kg', supIdx: 0, min: 15, expDays: 240 },
    { name: 'Refined Sugar (चीनी)', hindiAliases: ['चीनी', 'chini', 'cheeni', 'sugar', 'shakkar'], category: 'Staples', brand: 'Uttam', purchaseRs: 41, sellingRs: 48, gst: 5, qty: 11, unit: 'kg', supIdx: 0, min: 15, expDays: 300 },
    { name: 'Toor Dal (अरहर दाल)', hindiAliases: ['दाल', 'dal', 'daal', 'toor dal', 'arhar'], category: 'Pulses', brand: 'Tata Sampann', purchaseRs: 138, sellingRs: 165, gst: 0, qty: 34, unit: 'kg', supIdx: 0, min: 12, expDays: 180 },
    { name: 'Aashirvaad Atta (10kg)', hindiAliases: ['आटा', 'atta', 'flour'], category: 'Flour & Atta', brand: 'Aashirvaad', purchaseRs: 385, sellingRs: 435, gst: 0, qty: 18, unit: 'bag', supIdx: 0, min: 6, expDays: 95 },
    { name: 'Parle-G Gold Biscuits', hindiAliases: ['बिस्कुट', 'biscuit', 'biscuits', 'parle'], category: 'Biscuits & Snacks', brand: 'Parle', purchaseRs: 8.5, sellingRs: 10, gst: 18, qty: 14, unit: 'packet', supIdx: 2, min: 20, expDays: 140 },
    { name: 'Amul Taaza Milk (500ml)', hindiAliases: ['दूध', 'doodh', 'milk', 'amul'], category: 'Dairy', brand: 'Amul', purchaseRs: 25, sellingRs: 28, gst: 0, qty: 24, unit: 'packet', supIdx: 3, min: 12, expDays: 5 },
    { name: 'Fortune Mustard Oil (1L)', hindiAliases: ['तेल', 'tel', 'सरसों तेल', 'mustard oil', 'oil'], category: 'Oils & Ghee', brand: 'Fortune', purchaseRs: 142, sellingRs: 168, gst: 5, qty: 28, unit: 'bottle', supIdx: 1, min: 10, expDays: 210 },
    { name: 'Tata Tea Gold (250g)', hindiAliases: ['चाय', 'चाय पत्ती', 'chai', 'tea'], category: 'Beverages', brand: 'Tata Tea', purchaseRs: 128, sellingRs: 155, gst: 5, qty: 22, unit: 'packet', supIdx: 2, min: 8, expDays: 260 },
    { name: 'Tata Salt (1kg)', hindiAliases: ['नमक', 'namak', 'salt'], category: 'Staples', brand: 'Tata', purchaseRs: 23, sellingRs: 28, gst: 0, qty: 40, unit: 'packet', supIdx: 0, min: 15, expDays: 450 },
    { name: 'Maggi 2-Minute Noodles', hindiAliases: ['मैगी', 'maggi', 'noodles'], category: 'Instant Food', brand: 'Nestle', purchaseRs: 12, sellingRs: 14, gst: 18, qty: 55, unit: 'packet', supIdx: 2, min: 20, expDays: 160 },
    { name: 'Amul Butter (100g)', hindiAliases: ['मक्खन', 'makkhan', 'butter'], category: 'Dairy', brand: 'Amul', purchaseRs: 52, sellingRs: 58, gst: 12, qty: 9, unit: 'pack', supIdx: 3, min: 10, expDays: 14 },
    { name: 'Amul Pure Ghee (500ml)', hindiAliases: ['घी', 'ghee'], category: 'Oils & Ghee', brand: 'Amul', purchaseRs: 295, sellingRs: 335, gst: 12, qty: 14, unit: 'jar', supIdx: 1, min: 5, expDays: 190 },
    { name: 'Moong Dal Yellow', hindiAliases: ['मूंग दाल', 'moong dal'], category: 'Pulses', brand: 'Loose Premium', purchaseRs: 112, sellingRs: 135, gst: 0, qty: 26, unit: 'kg', supIdx: 0, min: 10, expDays: 170 },
    { name: 'Chana Dal', hindiAliases: ['चना दाल', 'chana dal'], category: 'Pulses', brand: 'Loose Premium', purchaseRs: 82, sellingRs: 98, gst: 0, qty: 22, unit: 'kg', supIdx: 0, min: 10, expDays: 175 },
    { name: 'Masoor Dal Red', hindiAliases: ['मसूर दाल', 'masoor dal'], category: 'Pulses', brand: 'Loose Premium', purchaseRs: 88, sellingRs: 106, gst: 0, qty: 19, unit: 'kg', supIdx: 0, min: 8, expDays: 180 },
    { name: 'Rajma Chitra', hindiAliases: ['राजमा', 'rajma'], category: 'Pulses', brand: 'Loose Premium', purchaseRs: 124, sellingRs: 148, gst: 0, qty: 15, unit: 'kg', supIdx: 0, min: 6, expDays: 200 },
    { name: 'Kabuli Chana', hindiAliases: ['काबुली चना', 'chana', 'chickpeas'], category: 'Pulses', brand: 'Loose Premium', purchaseRs: 130, sellingRs: 156, gst: 0, qty: 16, unit: 'kg', supIdx: 0, min: 6, expDays: 210 },
    { name: 'Poha Thick (500g)', hindiAliases: ['पोहा', 'poha'], category: 'Breakfast', brand: 'Rajdhani', purchaseRs: 32, sellingRs: 42, gst: 5, qty: 24, unit: 'packet', supIdx: 0, min: 8, expDays: 150 },
    { name: 'Besan (500g)', hindiAliases: ['बेसन', 'besan'], category: 'Flour & Atta', brand: 'Fortune', purchaseRs: 52, sellingRs: 64, gst: 0, qty: 21, unit: 'packet', supIdx: 0, min: 8, expDays: 120 },
    { name: 'Sooji / Rava (500g)', hindiAliases: ['सूजी', 'sooji', 'rava'], category: 'Flour & Atta', brand: 'Rajdhani', purchaseRs: 28, sellingRs: 36, gst: 0, qty: 18, unit: 'packet', supIdx: 0, min: 8, expDays: 120 },
    { name: 'MDH Haldi Powder (200g)', hindiAliases: ['हल्दी', 'haldi', 'turmeric'], category: 'Spices & Masala', brand: 'MDH', purchaseRs: 58, sellingRs: 72, gst: 5, qty: 17, unit: 'pack', supIdx: 1, min: 6, expDays: 240 },
    { name: 'MDH Mirch Powder (200g)', hindiAliases: ['मिर्च', 'mirch', 'chilli'], category: 'Spices & Masala', brand: 'MDH', purchaseRs: 74, sellingRs: 92, gst: 5, qty: 15, unit: 'pack', supIdx: 1, min: 6, expDays: 230 },
    { name: 'Everest Garam Masala (100g)', hindiAliases: ['गरम मसाला', 'garam masala', 'masala'], category: 'Spices & Masala', brand: 'Everest', purchaseRs: 78, sellingRs: 95, gst: 5, qty: 19, unit: 'pack', supIdx: 1, min: 6, expDays: 250 },
    { name: 'Catch Jeera Whole (100g)', hindiAliases: ['जीरा', 'jeera', 'cumin'], category: 'Spices & Masala', brand: 'Catch', purchaseRs: 66, sellingRs: 82, gst: 5, qty: 12, unit: 'pack', supIdx: 1, min: 5, expDays: 220 },
    { name: 'Saffola Gold Oil (1L)', hindiAliases: ['सफोला', 'saffola', 'cooking oil'], category: 'Oils & Ghee', brand: 'Saffola', purchaseRs: 162, sellingRs: 190, gst: 5, qty: 14, unit: 'pouch', supIdx: 1, min: 6, expDays: 200 },
    { name: 'Britannia Good Day Cashew', hindiAliases: ['गुड डे', 'good day'], category: 'Biscuits & Snacks', brand: 'Britannia', purchaseRs: 17, sellingRs: 20, gst: 18, qty: 30, unit: 'packet', supIdx: 2, min: 10, expDays: 140 },
    { name: 'Haldiram Aloo Bhujia (200g)', hindiAliases: ['भुजिया', 'namkeen', 'bhujia'], category: 'Biscuits & Snacks', brand: 'Haldiram', purchaseRs: 42, sellingRs: 52, gst: 12, qty: 24, unit: 'packet', supIdx: 2, min: 8, expDays: 110 },
    { name: 'Lay’s Classic Salted (50g)', hindiAliases: ['चिप्स', 'lays', 'chips'], category: 'Biscuits & Snacks', brand: 'PepsiCo', purchaseRs: 17, sellingRs: 20, gst: 12, qty: 35, unit: 'packet', supIdx: 2, min: 12, expDays: 90 },
    { name: 'Nescafe Classic Coffee (45g)', hindiAliases: ['कॉफी', 'coffee', 'nescafe'], category: 'Beverages', brand: 'Nestle', purchaseRs: 145, sellingRs: 175, gst: 18, qty: 11, unit: 'jar', supIdx: 2, min: 5, expDays: 300 },
    { name: 'Bournvita (500g)', hindiAliases: ['बॉर्नविटा', 'bournvita'], category: 'Beverages', brand: 'Cadbury', purchaseRs: 210, sellingRs: 245, gst: 18, qty: 8, unit: 'jar', supIdx: 2, min: 4, expDays: 210 },
    { name: 'Coca-Cola (750ml)', hindiAliases: ['कोल्ड ड्रिंक', 'coke', 'cold drink'], category: 'Beverages', brand: 'Coca-Cola', purchaseRs: 33, sellingRs: 40, gst: 28, qty: 26, unit: 'bottle', supIdx: 3, min: 12, expDays: 100 },
    { name: 'Frooti Mango Pack (200ml)', hindiAliases: ['फ्रूटी', 'frooti', 'juice'], category: 'Beverages', brand: 'Parle Agro', purchaseRs: 8.5, sellingRs: 10, gst: 12, qty: 42, unit: 'pack', supIdx: 3, min: 15, expDays: 85 },
    { name: 'Mother Dairy Paneer (200g)', hindiAliases: ['पनीर', 'paneer'], category: 'Dairy', brand: 'Mother Dairy', purchaseRs: 78, sellingRs: 92, gst: 5, qty: 6, unit: 'pack', supIdx: 3, min: 5, expDays: 6 },
    { name: 'Harvest Gold Brown Bread', hindiAliases: ['ब्रेड', 'bread'], category: 'Dairy', brand: 'Harvest Gold', purchaseRs: 42, sellingRs: 50, gst: 0, qty: 10, unit: 'loaf', supIdx: 3, min: 6, expDays: 4 },
    { name: 'Amul Masti Dahi (400g)', hindiAliases: ['दही', 'dahi', 'curd'], category: 'Dairy', brand: 'Amul', purchaseRs: 30, sellingRs: 35, gst: 0, qty: 14, unit: 'cup', supIdx: 3, min: 6, expDays: 7 },
    { name: 'Dettol Original Soap (125g)', hindiAliases: ['साबुन', 'sabun', 'soap', 'dettol'], category: 'Personal Care', brand: 'Dettol', purchaseRs: 38, sellingRs: 46, gst: 18, qty: 28, unit: 'bar', supIdx: 2, min: 10, expDays: 400 },
    { name: 'Colgate Strong Teeth (200g)', hindiAliases: ['टूथपेस्ट', 'colgate', 'toothpaste'], category: 'Personal Care', brand: 'Colgate', purchaseRs: 94, sellingRs: 115, gst: 18, qty: 16, unit: 'tube', supIdx: 2, min: 6, expDays: 360 },
    { name: 'Clinic Plus Shampoo (175ml)', hindiAliases: ['शैम्पू', 'shampoo'], category: 'Personal Care', brand: 'HUL', purchaseRs: 96, sellingRs: 118, gst: 18, qty: 12, unit: 'bottle', supIdx: 2, min: 5, expDays: 360 },
    { name: 'Parachute Coconut Oil (200ml)', hindiAliases: ['नारियल तेल', 'coconut oil', 'parachute'], category: 'Personal Care', brand: 'Marico', purchaseRs: 72, sellingRs: 88, gst: 18, qty: 15, unit: 'bottle', supIdx: 2, min: 6, expDays: 320 },
    { name: 'Surf Excel Easy Wash (1kg)', hindiAliases: ['सर्फ', 'surf', 'detergent'], category: 'Household', brand: 'HUL', purchaseRs: 118, sellingRs: 142, gst: 18, qty: 14, unit: 'pack', supIdx: 4, min: 6, expDays: 365 },
    { name: 'Vim Dishwash Gel (500ml)', hindiAliases: ['विम', 'vim', 'dishwash'], category: 'Household', brand: 'HUL', purchaseRs: 92, sellingRs: 112, gst: 18, qty: 11, unit: 'bottle', supIdx: 4, min: 5, expDays: 365 },
    { name: 'Harpic Toilet Cleaner (500ml)', hindiAliases: ['हार्पिक', 'harpic'], category: 'Household', brand: 'Reckitt', purchaseRs: 88, sellingRs: 106, gst: 18, qty: 9, unit: 'bottle', supIdx: 4, min: 4, expDays: 365 },
    { name: 'Lizol Floor Cleaner (500ml)', hindiAliases: ['लिज़ोल', 'lizol'], category: 'Household', brand: 'Reckitt', purchaseRs: 94, sellingRs: 114, gst: 18, qty: 8, unit: 'bottle', supIdx: 4, min: 4, expDays: 365 },
    { name: 'Good Knight Gold Flash Refill', hindiAliases: ['मच्छर', 'good knight', 'coil'], category: 'Household', brand: 'Godrej', purchaseRs: 72, sellingRs: 86, gst: 18, qty: 13, unit: 'pack', supIdx: 4, min: 5, expDays: 400 },
    { name: 'Kissan Fresh Tomato Ketchup (500g)', hindiAliases: ['सॉस', 'ketchup', 'sauce'], category: 'Instant Food', brand: 'HUL', purchaseRs: 98, sellingRs: 120, gst: 12, qty: 10, unit: 'bottle', supIdx: 2, min: 4, expDays: 180 },
    { name: 'Dabur Honey (250g)', hindiAliases: ['शहद', 'honey', 'shahad'], category: 'Staples', brand: 'Dabur', purchaseRs: 105, sellingRs: 128, gst: 5, qty: 9, unit: 'jar', supIdx: 1, min: 4, expDays: 365 },
    { name: 'Cardamom Green Elaichi (50g)', hindiAliases: ['इलायची', 'elaichi', 'cardamom'], category: 'Spices & Masala', brand: 'Loose Premium', purchaseRs: 135, sellingRs: 165, gst: 5, qty: 7, unit: 'pack', supIdx: 1, min: 3, expDays: 220 },
    { name: 'Whole Cashew Kaju (250g)', hindiAliases: ['काजू', 'kaju', 'cashew'], category: 'Dry Fruits', brand: 'Tulsi', purchaseRs: 220, sellingRs: 265, gst: 12, qty: 6, unit: 'pack', supIdx: 1, min: 4, expDays: 180 },
    { name: 'Almonds Badam (250g)', hindiAliases: ['बादाम', 'badam', 'almonds'], category: 'Dry Fruits', brand: 'Tulsi', purchaseRs: 195, sellingRs: 240, gst: 12, qty: 0, unit: 'pack', supIdx: 1, min: 4, expDays: 180 },
    { name: 'Agarbatti Mangaldeep (100g)', hindiAliases: ['अगरबत्ती', 'agarbatti', 'incense'], category: 'Pooja Needs', brand: 'ITC', purchaseRs: 34, sellingRs: 45, gst: 5, qty: 19, unit: 'pack', supIdx: 4, min: 6, expDays: 450 },
  ];

  const products: Product[] = rawProducts.map((rp, idx) => {
    const sup = suppliers[rp.supIdx];
    const id = `prod-${String(idx + 1).padStart(2, '0')}`;
    sup.catalogProductIds.push(id);
    return {
      id,
      name: rp.name,
      hindiAliases: rp.hindiAliases,
      category: rp.category,
      brand: rp.brand,
      sku: `SK-${1001 + idx}`,
      barcode: `890105800${String(101 + idx)}`,
      purchasePricePaise: toPaise(rp.purchaseRs),
      sellingPricePaise: toPaise(rp.sellingRs),
      gstRatePercent: rp.gst,
      quantity: rp.qty,
      unit: rp.unit,
      supplierId: sup.id,
      supplierName: sup.name,
      minStockLevel: rp.min,
      expiryDate: daysFromNowDate(rp.expDays),
      batchNumber: `B26-${String(10 + idx)}`,
    };
  });

  // 15 Customers
  const customers: Customer[] = [
    { id: 'cust-01', name: 'Ramesh Verma', phone: '+91 98101 23101', balancePaise: toPaise(1450), creditLimitPaise: toPaise(5000), loyaltyPoints: 240, lastActivityAt: daysAgoISO(1), dueDate: daysFromNowDate(-3), notes: 'Regular morning milk & monthly ration buyer' },
    { id: 'cust-02', name: 'Seema Devi', phone: '+91 98102 45102', balancePaise: toPaise(820), creditLimitPaise: toPaise(3000), loyaltyPoints: 180, lastActivityAt: daysAgoISO(2), dueDate: daysFromNowDate(5), notes: 'Pays every Sunday via UPI' },
    { id: 'cust-03', name: 'Suresh Patel', phone: '+91 98103 67103', balancePaise: toPaise(2100), creditLimitPaise: toPaise(6000), loyaltyPoints: 390, lastActivityAt: daysAgoISO(4), dueDate: daysFromNowDate(-5), notes: 'Tea stall owner nearby' },
    { id: 'cust-04', name: 'Anita Joshi', phone: '+91 98104 89104', balancePaise: toPaise(450), creditLimitPaise: toPaise(2500), loyaltyPoints: 150, lastActivityAt: daysAgoISO(3), dueDate: daysFromNowDate(7) },
    { id: 'cust-05', name: 'Vijay Kumar', phone: '+91 98105 11105', balancePaise: toPaise(1280), creditLimitPaise: toPaise(4000), loyaltyPoints: 210, lastActivityAt: daysAgoISO(6), dueDate: daysFromNowDate(-1) },
    { id: 'cust-06', name: 'Pooja Gupta', phone: '+91 98106 22106', balancePaise: 0, creditLimitPaise: toPaise(3000), loyaltyPoints: 310, lastActivityAt: daysAgoISO(1) },
    { id: 'cust-07', name: 'Mahesh Yadav', phone: '+91 98107 33107', balancePaise: toPaise(690), creditLimitPaise: toPaise(3000), loyaltyPoints: 120, lastActivityAt: daysAgoISO(5), dueDate: daysFromNowDate(4) },
    { id: 'cust-08', name: 'Kavita Joshi', phone: '+91 98108 44108', balancePaise: 0, creditLimitPaise: toPaise(2500), loyaltyPoints: 275, lastActivityAt: daysAgoISO(2) },
    { id: 'cust-09', name: 'Rajesh Nair', phone: '+91 98109 55109', balancePaise: toPaise(950), creditLimitPaise: toPaise(4000), loyaltyPoints: 195, lastActivityAt: daysAgoISO(7), dueDate: daysFromNowDate(2) },
    { id: 'cust-10', name: 'Sunita Mishra', phone: '+91 98110 66110', balancePaise: toPaise(380), creditLimitPaise: toPaise(2000), loyaltyPoints: 140, lastActivityAt: daysAgoISO(3), dueDate: daysFromNowDate(10) },
    { id: 'cust-11', name: 'Deepak Tiwari', phone: '+91 98111 77111', balancePaise: toPaise(540), creditLimitPaise: toPaise(2500), loyaltyPoints: 90, lastActivityAt: daysAgoISO(8), dueDate: daysFromNowDate(3) },
    { id: 'cust-12', name: 'Meena Kumari', phone: '+91 98112 88112', balancePaise: 0, creditLimitPaise: toPaise(2000), loyaltyPoints: 205, lastActivityAt: daysAgoISO(4) },
    { id: 'cust-13', name: 'Arvind Singh', phone: '+91 98113 99113', balancePaise: toPaise(760), creditLimitPaise: toPaise(3500), loyaltyPoints: 165, lastActivityAt: daysAgoISO(5), dueDate: daysFromNowDate(6) },
    { id: 'cust-14', name: 'Rekha Agarwal', phone: '+91 98114 10114', balancePaise: 0, creditLimitPaise: toPaise(3000), loyaltyPoints: 260, lastActivityAt: daysAgoISO(2) },
    { id: 'cust-15', name: 'Harish Chauhan', phone: '+91 98115 20115', balancePaise: toPaise(410), creditLimitPaise: toPaise(2500), loyaltyPoints: 115, lastActivityAt: daysAgoISO(6), dueDate: daysFromNowDate(8) },
  ];

  // Credit ledger history
  const creditEntries: CustomerCreditEntry[] = [
    { id: 'ce-1', customerId: 'cust-01', customerName: 'Ramesh Verma', timestamp: daysAgoISO(5, 10, 15), type: 'credit_given', amountPaise: toPaise(1850), note: 'Monthly atta, dal & oil pack', source: 'Voice', balanceAfterPaise: toPaise(1850) },
    { id: 'ce-2', customerId: 'cust-01', customerName: 'Ramesh Verma', timestamp: daysAgoISO(2, 18, 20), type: 'repayment', amountPaise: toPaise(400), paymentMethod: 'upi', note: 'Partial UPI repayment', source: 'Voice', balanceAfterPaise: toPaise(1450) },
    { id: 'ce-3', customerId: 'cust-02', customerName: 'Seema Devi', timestamp: daysAgoISO(4, 12, 10), type: 'credit_given', amountPaise: toPaise(820), note: 'Rice, tea & spices', source: 'Manual Entry', balanceAfterPaise: toPaise(820) },
    { id: 'ce-4', customerId: 'cust-03', customerName: 'Suresh Patel', timestamp: daysAgoISO(6, 9, 30), type: 'credit_given', amountPaise: toPaise(2100), note: 'Bulk milk, sugar & tea leaves for stall', source: 'Voice', balanceAfterPaise: toPaise(2100) },
  ];

  // Generate 30 days of realistic sales
  const sales: Sale[] = [];
  const taxRecords: TaxRecord[] = [];
  const cashbook: CashbookEntry[] = [
    {
      id: 'cb-open',
      timestamp: daysAgoISO(30, 8, 0),
      type: 'opening',
      direction: 'in',
      amountPaise: toPaise(6500),
      description: 'Opening cash drawer balance',
      source: 'Imported Record',
    },
  ];
  const inventoryMovements: InventoryMovement[] = [];
  const activityLogs: ActivityLog[] = [];

  // Deterministic pattern of 30 days of sales + 2 today sales
  const baskets = [
    [0, 2, 6],      // Rice, Dal, Mustard Oil
    [4, 5, 1],      // Biscuits, Milk, Sugar
    [7, 1, 5],      // Tea, Sugar, Milk
    [3, 8, 20],     // Atta, Salt, Haldi
    [9, 25, 30],    // Maggi, Good Day, Coke
    [11, 17, 18],   // Ghee, Poha, Besan
    [35, 36, 39],   // Dettol, Colgate, Surf Excel
    [26, 27, 31],   // Bhujia, Lays, Frooti
  ];

  let invoiceCounter = 1001;
  for (let d = 29; d >= 0; d--) {
    const ordersToday = d === 0 ? 5 : d <= 6 ? 6 : 4;
    for (let j = 0; j < ordersToday; j++) {
      const basketIdx = (d + j) % baskets.length;
      const itemIndices = baskets[basketIdx];
      const saleItems: SaleItem[] = itemIndices.map((pIdx, k) => {
        const p = products[pIdx];
        const qty = k === 0 ? 3 : 2;
        return {
          productId: p.id,
          productName: p.name,
          quantity: qty,
          unit: p.unit,
          unitPricePaise: p.sellingPricePaise,
          purchasePricePaise: p.purchasePricePaise,
          gstRatePercent: p.gstRatePercent,
          lineTotalPaise: Math.round(qty * p.sellingPricePaise),
          cogsPaise: Math.round(qty * p.purchasePricePaise),
        };
      });

      const totals = calculateSaleTotals(saleItems, 0, true);
      const isUpi = (d + j) % 3 === 1;
      const isSplit = (d + j) % 4 === 2;
      const cashPaise = isSplit ? Math.round(totals.totalPaise * 0.6) : isUpi ? 0 : totals.totalPaise;
      const upiPaise = isSplit ? totals.totalPaise - cashPaise : isUpi ? totals.totalPaise : 0;

      const saleId = `sale-${invoiceCounter}`;
      const invNo = `INV-2026-${invoiceCounter}`;
      const ts = daysAgoISO(d, 10 + j * 3, 15 + j * 10);
      const customer = customers[(d + j) % customers.length];

      const sale: Sale = {
        id: saleId,
        invoiceNumber: invNo,
        timestamp: ts,
        customerId: customer.id,
        customerName: customer.name,
        items: saleItems,
        subtotalPaise: totals.subtotalPaise,
        discountPaise: 0,
        taxPaise: totals.taxPaise,
        totalPaise: totals.totalPaise,
        cogsPaise: totals.cogsPaise,
        paymentMethod: isSplit ? 'split' : isUpi ? 'upi' : 'cash',
        paymentBreakdown: {
          cashPaise,
          upiPaise,
          cardPaise: 0,
          bankTransferPaise: 0,
          creditPaise: 0,
        },
        paymentVerified: false,
        source: j === 0 ? 'Voice' : 'Manual Entry',
      };
      sales.unshift(sale);

      if (cashPaise > 0) {
        cashbook.push({
          id: `cb-sale-${invoiceCounter}`,
          timestamp: ts,
          type: 'cash_sale',
          direction: 'in',
          amountPaise: cashPaise,
          description: `Cash from ${invNo}`,
          source: sale.source,
          relatedId: saleId,
        });
      }

      const gst = calculateGSTBreakdown(totals.totalPaise, 5, { inclusive: true });
      taxRecords.unshift({
        id: `tax-${invoiceCounter}`,
        timestamp: ts,
        invoiceNumber: invNo,
        partyName: customer.name,
        type: 'sales_invoice',
        taxableValuePaise: gst.taxableValuePaise,
        gstRatePercent: 5,
        cgstPaise: gst.cgstPaise,
        sgstPaise: gst.sgstPaise,
        igstPaise: 0,
        totalInvoicePaise: totals.totalPaise,
        isInterstate: false,
      });

      if (d <= 2) {
        activityLogs.unshift({
          id: `act-sale-${invoiceCounter}`,
          timestamp: ts,
          type: 'sale',
          description: `Sale ${invNo} to ${customer.name} (${saleItems.map((i) => `${i.quantity} ${i.unit} ${i.productName}`).join(', ')})`,
          amountPaise: totals.totalPaise,
          source: sale.source,
          relatedIds: [saleId],
        });
      }

      invoiceCounter++;
    }
  }

  // Expenses over the month
  const expenses: Expense[] = [
    { id: 'exp-1', timestamp: daysAgoISO(0, 9, 45), category: 'Transport', description: 'Tempo delivery unloading charges', amountPaise: toPaise(180), paymentMethod: 'cash', source: 'Voice' },
    { id: 'exp-2', timestamp: daysAgoISO(2, 16, 10), category: 'Utilities', description: 'Shop electricity & freezer bill', amountPaise: toPaise(1450), paymentMethod: 'upi', source: 'Manual Entry' },
    { id: 'exp-3', timestamp: daysAgoISO(5, 11, 0), category: 'Packaging', description: 'Paper bags & packing tape bundle', amountPaise: toPaise(420), paymentMethod: 'cash', source: 'Voice' },
    { id: 'exp-4', timestamp: daysAgoISO(12, 10, 0), category: 'Staff', description: 'Helper weekly wages (Raju)', amountPaise: toPaise(2200), paymentMethod: 'cash', source: 'Manual Entry' },
    { id: 'exp-5', timestamp: daysAgoISO(20, 10, 30), category: 'Rent', description: 'Monthly shop maintenance & water', amountPaise: toPaise(1500), paymentMethod: 'upi', source: 'Imported Record' },
  ];

  for (const e of expenses) {
    if (e.paymentMethod === 'cash') {
      cashbook.push({
        id: `cb-${e.id}`,
        timestamp: e.timestamp,
        type: 'cash_expense',
        direction: 'out',
        amountPaise: e.amountPaise,
        description: e.description,
        source: e.source,
        relatedId: e.id,
      });
    }
  }

  // Initial recent stock movements
  inventoryMovements.push(
    {
      id: 'mov-1',
      timestamp: daysAgoISO(1, 9, 15),
      productId: 'prod-01',
      productName: products[0].name,
      type: 'purchase',
      deltaQuantity: 25,
      previousQuantity: 23,
      newQuantity: 48,
      unitCostPaise: products[0].purchasePricePaise,
      reason: 'Restocked from Mahalaxmi Wholesale Mandi',
      source: 'Manual Entry',
    },
    {
      id: 'mov-2',
      timestamp: daysAgoISO(0, 10, 20),
      productId: 'prod-06',
      productName: products[5].name,
      type: 'stock_add',
      deltaQuantity: 20,
      previousQuantity: 4,
      newQuantity: 24,
      unitCostPaise: products[5].purchasePricePaise,
      reason: 'Morning dairy crate delivery',
      source: 'Voice',
    }
  );

  const purchaseOrders: PurchaseOrder[] = [
    {
      id: 'po-101',
      poNumber: 'PO-2026-101',
      timestamp: daysAgoISO(3, 15, 0),
      supplierId: 'sup-1',
      supplierName: suppliers[0].name,
      items: [
        {
          productId: products[0].id,
          productName: products[0].name,
          quantity: 25,
          unit: products[0].unit,
          unitCostPaise: products[0].purchasePricePaise,
          lineTotalPaise: 25 * products[0].purchasePricePaise,
        },
      ],
      totalPaise: 25 * products[0].purchasePricePaise,
      status: 'received',
      expectedDeliveryDate: daysFromNowDate(-2),
      paymentStatus: 'paid',
      source: 'Manual Entry',
    },
    {
      id: 'po-102',
      poNumber: 'PO-2026-102',
      timestamp: daysAgoISO(1, 17, 45),
      supplierId: 'sup-2',
      supplierName: suppliers[1].name,
      items: [
        {
          productId: products[6].id,
          productName: products[6].name,
          quantity: 12,
          unit: products[6].unit,
          unitCostPaise: products[6].purchasePricePaise,
          lineTotalPaise: 12 * products[6].purchasePricePaise,
        },
      ],
      totalPaise: 12 * products[6].purchasePricePaise,
      status: 'ordered',
      expectedDeliveryDate: daysFromNowDate(1),
      paymentStatus: 'pending',
      source: 'Voice',
    },
  ];

  const reminders: Reminder[] = [
    {
      id: 'rem-1',
      title: 'Follow up with Ramesh Verma for overdue khata',
      category: 'customer_credit_due',
      dueAt: daysAgoISO(0, 17, 0),
      recurring: 'none',
      status: 'pending',
      relatedName: 'Ramesh Verma',
      amountPaise: toPaise(1450),
      source: 'Voice',
    },
    {
      id: 'rem-2',
      title: 'Pay Annapurna Edible Oils for PO-2026-102',
      category: 'supplier_payment',
      dueAt: daysFromNowDate(1) + 'T10:00:00.000Z',
      recurring: 'none',
      status: 'pending',
      relatedName: suppliers[1].name,
      amountPaise: 12 * products[6].purchasePricePaise,
      source: 'Voice',
    },
    {
      id: 'rem-3',
      title: 'Daily evening cash closing check',
      category: 'cash_closing',
      dueAt: daysFromNowDate(0) + 'T21:30:00.000Z',
      recurring: 'daily',
      status: 'pending',
      source: 'Manual Entry',
    },
    {
      id: 'rem-4',
      title: 'Clear Amul Taaza Milk & Harvest Bread before expiry',
      category: 'product_expiry',
      dueAt: daysFromNowDate(1) + 'T09:00:00.000Z',
      recurring: 'none',
      status: 'pending',
      source: 'Manual Entry',
    },
  ];

  // Record purchase invoice tax entry for PO-2026-101 so Input Tax Credit (ITC) is tracked
  const po101Tax = calculateGSTBreakdown(25 * products[0].purchasePricePaise, products[0].gstRatePercent, {
    inclusive: true,
  });
  taxRecords.unshift({
    id: 'tax-po-101',
    timestamp: daysAgoISO(3, 16, 0),
    invoiceNumber: 'PO-2026-101',
    partyName: suppliers[0].name,
    type: 'purchase_invoice',
    taxableValuePaise: po101Tax.taxableValuePaise,
    gstRatePercent: products[0].gstRatePercent,
    cgstPaise: po101Tax.cgstPaise,
    sgstPaise: po101Tax.sgstPaise,
    igstPaise: po101Tax.igstPaise,
    totalInvoicePaise: 25 * products[0].purchasePricePaise,
    isInterstate: false,
  });

  // Add initial expense & credit logs to activity feed
  activityLogs.unshift(
    {
      id: 'act-exp-1',
      timestamp: daysAgoISO(0, 9, 45),
      type: 'expense',
      description: 'Tempo delivery unloading charges',
      amountPaise: toPaise(180),
      source: 'Voice',
      relatedIds: ['exp-1'],
    },
    {
      id: 'act-mov-2',
      timestamp: daysAgoISO(0, 10, 20),
      type: 'stock',
      description: 'Added 20 packet Amul Taaza Milk (500ml)',
      source: 'Voice',
      relatedIds: ['prod-06'],
      previousValue: '4 packet',
      updatedValue: '24 packet',
    }
  );

  // Sort activity logs newest first
  activityLogs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  return {
    shop: {
      id: 'shop-annapurna-kirana',
      name: 'Annapurna General Store',
      hindiName: 'अन्नपूर्णा जनरल स्टोर',
      ownerName: 'Arvind Patel',
      phone: '+91 98250 55200',
      address: 'Shop 14, Main Market, Navrangpura',
      city: 'Ahmedabad, Gujarat',
      gstin: '24AABCA1429B1Z5',
      gstEnabled: true,
      language: 'hi',
      isDemo: true,
      openingCashPaise: toPaise(6500),
      avatarUrl: '/src/assets/images/store_owner_avatar.jpg',
    },
    products,
    inventoryMovements,
    customers,
    creditEntries,
    suppliers,
    sales,
    expenses,
    cashbook,
    cashClosings: [],
    purchaseOrders,
    reminders,
    taxRecords,
    activityLogs,
    voiceHistory: [
      {
        id: 'vh-seed-1',
        timestamp: daysAgoISO(0, 10, 20),
        transcript: '20 पैकेट अमूल दूध स्टॉक में जोड़ दो',
        detectedLanguage: 'hi',
        intent: 'stock_add',
        summary: 'Added 20 packet Amul Taaza Milk (500ml)',
        confirmed: true,
        responseText: 'Amul Taaza Milk में 20 पैकेट जोड़ दिए गए। अब कुल स्टॉक 24 पैकेट है।',
      },
    ],
  };
}

export function createBlankStoreSeed(shopName = 'My Digital Dukaan', ownerName = 'Store Owner'): StoreState {
  const now = new Date().toISOString();
  return {
    shop: {
      id: `shop-${Date.now().toString(36)}`,
      name: shopName,
      hindiName: 'मेरी डिजिटल दुकान',
      ownerName,
      phone: '',
      address: '',
      city: '',
      gstin: '',
      gstEnabled: true,
      language: 'hi',
      isDemo: false,
      openingCashPaise: 0,
      avatarUrl: '/src/assets/images/store_owner_avatar.jpg',
    },
    products: [],
    inventoryMovements: [],
    customers: [],
    creditEntries: [],
    suppliers: [],
    sales: [],
    expenses: [],
    cashbook: [
      {
        id: 'cb-open-blank',
        timestamp: now,
        type: 'opening',
        direction: 'in',
        amountPaise: 0,
        description: 'Opening cash drawer balance',
        source: 'Manual Entry',
      },
    ],
    cashClosings: [],
    purchaseOrders: [],
    reminders: [],
    taxRecords: [],
    activityLogs: [],
    voiceHistory: [],
  };
}

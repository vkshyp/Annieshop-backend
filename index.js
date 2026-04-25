const express = require("express");
const mongoose = require("mongoose");
const multer = require("multer");
const path = require("path");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
require("dotenv").config();

const app = express();
const port = 4000;

const BASE_URL = "https://annieshop-backend.onrender.com";

app.use(express.json());
app.use(cors());
app.use('/images', express.static('upload/images'));

// MongoDB
const mongoUri = process.env.MONGODB_URI;

if (!mongoUri) {
  throw new Error("MONGODB_URI is not set. Add it to backend/.env before starting the server.");
}

mongoose.connect(mongoUri);

// --------------------- STORAGE CONFIG ---------------------
const storage = multer.diskStorage({
  destination: './upload/images',
  filename: (req, file, cb) => {
    cb(null, `${file.fieldname}_${Date.now()}${path.extname(file.originalname)}`);
  }
});
const upload = multer({ storage });

const slugify = (value = "") =>
  String(value)
    .trim()
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const defaultCategories = [
  { name: "999 Store", slug: "999-store", image: "", highlighted: true, displayOrder: 0 },
  { name: "Katanas and weapons", slug: "katanas-and-weapons", image: "", highlighted: true, displayOrder: 1 },
  { name: "Pre Orders", slug: "pre-orders", image: "", highlighted: true, displayOrder: 2 },
  { name: "Japanese Og figures", slug: "japanese-og-figures", image: "", highlighted: true, displayOrder: 3 },
  { name: "Foundjoy and zd toys", slug: "foundjoy-and-zd-toys", image: "", highlighted: true, displayOrder: 4 },
  { name: "Premiums", slug: "premiums", image: "", highlighted: true, displayOrder: 5 },
  { name: "Manga & Comics", slug: "manga-and-comics", image: "", highlighted: true, displayOrder: 6 }
];

// --------------------- MODELS ---------------------
const Product = mongoose.model("Product", {
  id: Number,
  name: String,
  images: [String],
  category: String,
  subcategory: String,
  new_price: Number,
  old_price: Number,
  description: String,
  date: { type: Date, default: Date.now },
  available: { type: Boolean, default: true },
  popular: { type: Boolean, default: false },
  preorder: { type: Boolean, default: false }
});

const Order = mongoose.model("DetailedOrder", {
  id: Number,
  customer: {
    name: String,
    email: String,
    phone: String,
    address1: String,
    address2: String,
    city: String,
    state: String,
    postalCode: String,
    country: String
  },
  products: [{
    id: Number,
    name: String,
    quantity: Number,
    new_price: Number
  }],
  deliveryMethod: String,
  totalAmount: Number,
  amountDueNow: Number,
  amountDueLater: Number,
  preorderAdvancePercentage: Number,
  containsPreorder: { type: Boolean, default: false },
  status: { type: String, default: "pending" },
  date: { type: String, default: new Date().toISOString() }
});

const Customer = mongoose.model("Customer", {
  id: Number,
  name: String,
  email: { type: String, unique: true },
  joined: String,
  totalOrders: Number
});

const Setting = mongoose.model("Setting", {
  domain: String,
  profileImage: String,
  preorderAdvancePercentage: { type: Number, default: 0 }
});

const AdminSettings = mongoose.model("AdminSettings", {
  domain: String,
  profileImage: String,
  email: { type: String, unique: true },
  password: String,
  preorderAdvancePercentage: { type: Number, default: 0 }
});

const addressShape = {
  fullName: String,
  phone: String,
  address1: String,
  address2: String,
  city: String,
  state: String,
  postalCode: String,
  country: String
};

const normalizeAddress = (address = {}) => ({
  fullName: address.fullName || "",
  phone: address.phone || "",
  address1: address.address1 || "",
  address2: address.address2 || "",
  city: address.city || "",
  state: address.state || "",
  postalCode: address.postalCode || "",
  country: address.country || ""
});

const isMeaningfulAddress = (address = {}) =>
  Object.values(normalizeAddress(address)).some((value) => String(value || "").trim() !== "");

const User = mongoose.model("User", {
  name: String,
  email: { type: String, unique: true },
  password: String,
  phone: String,
  address: addressShape,
  addresses: [addressShape],
  selectedAddressIndex: { type: Number, default: 0 }
});

const Category = mongoose.model("Category", {
  id: Number,
  name: String,
  slug: { type: String, unique: true },
  image: String,
  highlighted: { type: Boolean, default: true },
  displayOrder: { type: Number, default: 0 }
});

const sortCategories = { displayOrder: 1, id: 1, name: 1 };

const ensureDefaultCategories = async () => {
  const count = await Category.countDocuments();
  if (count > 0) {
    return;
  }

  await Category.insertMany(
    defaultCategories.map((category, index) => ({
      id: index + 1,
      ...category
    }))
  );
};

// --------------------- IMAGE UPLOAD ROUTES ---------------------
app.post("/upload", upload.single('file'), (req, res) => {
  res.json({ success: 1, image_url: `${BASE_URL}/images/${req.file.filename}` });
});

app.post("/upload/multiple", upload.array("files", 5), (req, res) => {
  const image_urls = req.files.map(file => `${BASE_URL}/images/${file.filename}`);
  res.json({ success: 1, image_urls });
});

app.post("/upload/profile", upload.single('profile'), (req, res) => {
  res.json({ success: 1, image_url: `${BASE_URL}/images/${req.file.filename}` });
});

// --------------------- CATEGORY ROUTES ---------------------
app.get('/categories', async (req, res) => {
  await ensureDefaultCategories();
  const categories = await Category.find({}).sort(sortCategories);
  res.json(categories);
});

app.get('/highlightedcategories', async (req, res) => {
  await ensureDefaultCategories();
  const categories = await Category.find({ highlighted: true }).sort(sortCategories);
  res.json(categories);
});

app.post('/addcategory', async (req, res) => {
  const { name, image = "", highlighted = true, displayOrder = 0 } = req.body;
  const trimmedName = String(name || "").trim();

  if (!trimmedName) {
    return res.status(400).json({ success: false, message: "Category name is required" });
  }

  const slug = slugify(req.body.slug || trimmedName);
  const existing = await Category.findOne({ slug });
  if (existing) {
    return res.status(400).json({ success: false, message: "A category with this slug already exists" });
  }

  const categories = await Category.find({});
  const maxId = categories.reduce((max, category) => Math.max(max, category.id || 0), 0);
  const category = new Category({
    id: maxId + 1,
    name: trimmedName,
    slug,
    image,
    highlighted: Boolean(highlighted),
    displayOrder: Number(displayOrder) || 0
  });

  await category.save();
  res.json({ success: true, category });
});

app.post('/updatecategory', async (req, res) => {
  const { id, name, image = "", highlighted = true, displayOrder = 0 } = req.body;
  const trimmedName = String(name || "").trim();

  if (!trimmedName) {
    return res.status(400).json({ success: false, message: "Category name is required" });
  }

  const slug = slugify(req.body.slug || trimmedName);
  const duplicate = await Category.findOne({ slug, id: { $ne: Number(id) } });
  if (duplicate) {
    return res.status(400).json({ success: false, message: "A category with this slug already exists" });
  }

  const updated = await Category.findOneAndUpdate(
    { id: Number(id) },
    {
      name: trimmedName,
      slug,
      image,
      highlighted: Boolean(highlighted),
      displayOrder: Number(displayOrder) || 0
    },
    { new: true }
  );

  if (!updated) {
    return res.status(404).json({ success: false, message: "Category not found" });
  }

  res.json({ success: true, category: updated });
});

app.post('/togglecategoryhighlight', async (req, res) => {
  const { id, highlighted } = req.body;
  const updated = await Category.findOneAndUpdate(
    { id: Number(id) },
    { highlighted: Boolean(highlighted) },
    { new: true }
  );

  if (!updated) {
    return res.status(404).json({ success: false, message: "Category not found" });
  }

  res.json({ success: true, category: updated });
});

app.post('/removecategory', async (req, res) => {
  await Category.findOneAndDelete({ id: Number(req.body.id) });
  res.json({ success: true });
});

// --------------------- PRODUCT ROUTES ---------------------
app.post('/addproduct', async (req, res) => {
  const products = await Product.find({});
  const maxId = products.reduce((max, p) => Math.max(max, p.id || 0), 0);
  const id = maxId + 1;
  const product = new Product({ id, ...req.body });
  await product.save();
  res.json({ success: true, name: req.body.name });
});

app.post('/updateproduct', async (req, res) => {
  const { id, ...rest } = req.body;
  const updated = await Product.findOneAndUpdate({ id }, rest, { new: true });
  res.json({ success: true, updated });
});

app.post('/removeproduct', async (req, res) => {
  await Product.findOneAndDelete({ id: req.body.id });
  res.json({ success: true });
});

app.get('/allproducts', async (req, res) => {
  const products = await Product.find({});
  res.send(products);
});

app.post('/togglepopular', async (req, res) => {
  const { id, popular } = req.body;
  const updated = await Product.findOneAndUpdate({ id }, { popular }, { new: true });
  res.json({ success: true, updated });
});

app.post('/togglepreorder', async (req, res) => {
  const { id, preorder } = req.body;
  const updated = await Product.findOneAndUpdate({ id }, { preorder }, { new: true });
  res.json({ success: true, updated });
});

app.get('/popularproducts', async (req, res) => {
  const popular = await Product.find({ popular: true });
  res.json(popular);
});

app.get('/preorderproducts', async (req, res) => {
  const preorderProducts = await Product.find({ preorder: true });
  res.json(preorderProducts);
});

app.get('/newcollections', async (req, res) => {
  const latest = await Product.find({}).sort({ date: -1 }).limit(10);
  res.json(latest);
});

app.get('/product/:id', async (req, res) => {
  const product = await Product.findOne({ id: parseInt(req.params.id) });
  if (!product) return res.status(404).json({ success: false, message: "Not found" });
  res.json(product);
});

// --------------------- ORDER ROUTES ---------------------
app.post('/placeorder', async (req, res) => {
  try {
    const orders = await Order.find({});
    const maxId = orders.reduce((max, o) => Math.max(max, o.id || 0), 0);
    const id = maxId + 1;
    const newOrder = new Order({ id, ...req.body });
    await newOrder.save();
    res.json({ success: true, orderId: id });
  } catch (err) {
    console.error("Order save failed:", err);
    res.status(500).json({ success: false, message: "Failed to save order" });
  }
});

app.get('/allorders', async (req, res) => {
  const orders = await Order.find({});
  res.json(orders);
});

app.post('/updateorderstatus', async (req, res) => {
  const { id, status } = req.body;
  try {
    const order = await Order.findOneAndUpdate({ id }, { status }, { new: true });
    res.json({ success: true, updated: order });
  } catch (err) {
    res.status(500).json({ success: false, message: "Error updating status" });
  }
});

// --------------------- CUSTOMER ROUTES ---------------------
app.post('/addcustomer', async (req, res) => {
  const { email } = req.body;
  const exists = await Customer.findOne({ email });
  if (exists) return res.status(400).json({ success: false, message: "Email already exists" });

  const customers = await Customer.find({});
  const maxId = customers.reduce((max, c) => Math.max(max, c.id || 0), 0);
  const id = maxId + 1;

  const newCustomer = new Customer({ id, ...req.body });
  await newCustomer.save();
  res.json({ success: true });
});

app.post('/removecustomer', async (req, res) => {
  await Customer.findOneAndDelete({ id: req.body.id });
  res.json({ success: true });
});

app.get('/allcustomers', async (req, res) => {
  const customers = await Customer.find({});
  res.json(customers);
});

// --------------------- SETTINGS ROUTES ---------------------
app.get("/settings", async (req, res) => {
  const settings = await Setting.findOne({});
  const adminSettings = await AdminSettings.findOne({});

  if (!settings && !adminSettings) {
    return res.json({});
  }

  res.json({
    domain: settings?.domain || adminSettings?.domain || "",
    profileImage: settings?.profileImage || adminSettings?.profileImage || "",
    preorderAdvancePercentage: Number(
      settings?.preorderAdvancePercentage ??
      adminSettings?.preorderAdvancePercentage ??
      0
    )
  });
});

app.post("/savesettings", async (req, res) => {
  const { domain, profileImage, preorderAdvancePercentage } = req.body;
  const parsedPercentage = Number(preorderAdvancePercentage ?? 0);

  if (Number.isNaN(parsedPercentage) || parsedPercentage < 0 || parsedPercentage > 100) {
    return res.status(400).json({
      success: false,
      message: "Pre-order advance percentage must be between 0 and 100"
    });
  }

  let settings = await Setting.findOne({});
  if (settings) {
    settings.domain = domain;
    settings.profileImage = profileImage;
    settings.preorderAdvancePercentage = parsedPercentage;
  } else {
    settings = new Setting({ domain, profileImage, preorderAdvancePercentage: parsedPercentage });
  }
  await settings.save();
  res.json({ success: true });
});

// --------------------- ADMIN AUTH ROUTES ---------------------
app.post("/admin/login", async (req, res) => {
  const { email, password } = req.body;
  const admin = await AdminSettings.findOne({ email });
  if (!admin) return res.status(401).json({ success: false, message: "Admin not found" });

  const valid = await bcrypt.compare(password, admin.password);
  if (!valid) return res.status(401).json({ success: false, message: "Invalid password" });

  const token = jwt.sign({ adminId: admin._id }, "admin_jwt_secret", { expiresIn: "3d" });
  res.json({ success: true, token, admin: { email: admin.email, domain: admin.domain } });
});

app.post('/admin/settings', async (req, res) => {
  const { domain, profileImage, email, password, preorderAdvancePercentage } = req.body;
  const parsedPercentage = Number(preorderAdvancePercentage ?? 0);

  if (Number.isNaN(parsedPercentage) || parsedPercentage < 0 || parsedPercentage > 100) {
    return res.status(400).json({
      success: false,
      message: "Pre-order advance percentage must be between 0 and 100"
    });
  }

  let settings = await AdminSettings.findOne({});

  if (settings) {
    settings.domain = domain;
    settings.profileImage = profileImage;
    settings.email = email;
    settings.preorderAdvancePercentage = parsedPercentage;
    if (password) {
      const hashed = await bcrypt.hash(password, 10);
      settings.password = hashed;
    }
    await settings.save();
  } else {
    const hashed = await bcrypt.hash(password, 10);
    settings = new AdminSettings({
      domain,
      profileImage,
      email,
      password: hashed,
      preorderAdvancePercentage: parsedPercentage
    });
    await settings.save();
  }

  let storefrontSettings = await Setting.findOne({});
  if (storefrontSettings) {
    storefrontSettings.domain = domain;
    storefrontSettings.profileImage = profileImage;
    storefrontSettings.preorderAdvancePercentage = parsedPercentage;
  } else {
    storefrontSettings = new Setting({
      domain,
      profileImage,
      preorderAdvancePercentage: parsedPercentage
    });
  }

  await storefrontSettings.save();

  res.json({ success: true });
});

app.get('/admin/settings', async (req, res) => {
  const settings = await AdminSettings.findOne({});
  if (!settings) return res.json({});
  res.json({
    domain: settings.domain,
    profileImage: settings.profileImage,
    email: settings.email,
    preorderAdvancePercentage: settings.preorderAdvancePercentage ?? 0
  });
});

// --------------------- USER AUTH ---------------------
app.post("/signup", async (req, res) => {
  const { name, email, password } = req.body;
  const existing = await User.findOne({ email });
  if (existing) return res.status(400).json({ success: false, message: "Email exists" });

  const hashedPassword = await bcrypt.hash(password, 10);
  const newUser = new User({ name, email, password: hashedPassword, address: {}, addresses: [], selectedAddressIndex: 0 });
  await newUser.save();
  res.json({ success: true });
});

app.post("/login", async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email });
  if (!user || !(await bcrypt.compare(password, user.password))) {
    return res.status(401).json({ success: false, message: "Invalid credentials" });
  }

  const token = jwt.sign({ userId: user._id }, "your_jwt_secret", { expiresIn: "7d" });
  const normalizedAddresses = Array.isArray(user.addresses)
    ? user.addresses.map((entry) => normalizeAddress(entry)).filter(isMeaningfulAddress)
    : [];
  const legacyAddress = normalizeAddress(user.address || {});
  const addresses = normalizedAddresses.length > 0
    ? normalizedAddresses
    : (isMeaningfulAddress(legacyAddress) ? [legacyAddress] : []);
  const selectedAddressIndex = Math.min(
    Math.max(Number(user.selectedAddressIndex || 0), 0),
    Math.max(addresses.length - 1, 0)
  );

  res.json({
    success: true,
    token,
    user: {
      id: user._id,
      name: user.name,
      email: user.email,
      phone: user.phone || "",
      address: addresses[selectedAddressIndex] || legacyAddress,
      addresses,
      selectedAddressIndex
    }
  });
});

app.get("/user/profile", async (req, res) => {
  const { email } = req.query;

  if (!email) {
    return res.status(400).json({ success: false, message: "Email is required" });
  }

  const user = await User.findOne({ email });
  if (!user) {
    return res.status(404).json({ success: false, message: "User not found" });
  }

  const normalizedAddresses = Array.isArray(user.addresses)
    ? user.addresses.map((entry) => normalizeAddress(entry)).filter(isMeaningfulAddress)
    : [];
  const legacyAddress = normalizeAddress(user.address || {});
  const addresses = normalizedAddresses.length > 0
    ? normalizedAddresses
    : (isMeaningfulAddress(legacyAddress) ? [legacyAddress] : []);
  const selectedAddressIndex = Math.min(
    Math.max(Number(user.selectedAddressIndex || 0), 0),
    Math.max(addresses.length - 1, 0)
  );
  const primaryAddress = addresses[selectedAddressIndex] || legacyAddress;
  const orders = await Order.find({ "customer.email": email }).sort({ date: -1 });

  res.json({
    success: true,
    user: {
      id: user._id,
      name: user.name,
      email: user.email,
      phone: user.phone || "",
      address: primaryAddress,
      addresses,
      selectedAddressIndex
    },
    orders
  });
});

app.post("/user/profile/update", async (req, res) => {
  const {
    email,
    name,
    phone,
    address = {},
    addresses,
    selectedAddressIndex
  } = req.body;

  if (!email) {
    return res.status(400).json({ success: false, message: "Email is required" });
  }

  const user = await User.findOne({ email });
  if (!user) {
    return res.status(404).json({ success: false, message: "User not found" });
  }

  user.name = name || user.name;
  user.phone = phone ?? user.phone;
  const normalizedAddressList = Array.isArray(addresses)
    ? addresses.map((entry) => normalizeAddress(entry)).filter(isMeaningfulAddress)
    : [];
  const fallbackAddress = normalizeAddress(address);
  const nextAddresses = normalizedAddressList.length > 0
    ? normalizedAddressList
    : (isMeaningfulAddress(fallbackAddress) ? [fallbackAddress] : []);
  const nextSelectedIndex = Math.min(
    Math.max(Number(selectedAddressIndex || 0), 0),
    Math.max(nextAddresses.length - 1, 0)
  );
  const primaryAddress = nextAddresses[nextSelectedIndex] || fallbackAddress;

  user.address = primaryAddress;
  user.addresses = nextAddresses;
  user.selectedAddressIndex = nextSelectedIndex;

  await user.save();

  res.json({
    success: true,
    user: {
      id: user._id,
      name: user.name,
      email: user.email,
      phone: user.phone || "",
      address: user.address || {},
      addresses: user.addresses || [],
      selectedAddressIndex: user.selectedAddressIndex || 0
    }
  });
});

// --------------------- START SERVER ---------------------
app.listen(port, () => {
  console.log(`🚀 Server running on http://localhost:${port}`);
});

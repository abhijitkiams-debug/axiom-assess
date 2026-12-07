// LLD templates for the generated bank (specs/features/dsa-lld-bank). Multiple choice, no py.
// Correctness comes from curated concept tables (one defensible answer each) crossed with domains,
// or from small traces (state machine, LRU cache, rate limiter) computed here.
import type { Rng } from "../rng";
import type { DsaFamily } from "./types";

const py = (...lines: string[]) => "```python\n" + lines.join("\n") + "\n```";
const idx = (r: Rng, n: number) => r.int(0, n - 1);
const an = (w: string): string => (/^[aeiouAEIOU]/.test(w) ? `an ${w}` : `a ${w}`);
const An = (w: string): string => (/^[aeiouAEIOU]/.test(w) ? `An ${w}` : `A ${w}`);
const cap = (w: string) => w[0].toUpperCase() + w.slice(1);
const snake = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();

// ---------------------------------------------------------------- SOLID

type P = "srp" | "ocp" | "lsp" | "isp" | "dip";
const PRINCIPLES: P[] = ["srp", "ocp", "lsp", "isp", "dip"];
const P_NAME: Record<P, string> = {
  srp: "Single Responsibility Principle",
  ocp: "Open/Closed Principle",
  lsp: "Liskov Substitution Principle",
  isp: "Interface Segregation Principle",
  dip: "Dependency Inversion Principle",
};
// Pairs an expert could argue about for these scenarios are never offered together.
const P_EXCLUDE: Record<P, P[]> = { srp: [], ocp: ["srp"], lsp: ["isp"], isp: ["lsp"], dip: ["ocp"] };

interface Scenario { p: P; prose: string; code: string; why: string; fix: string; badFixes: string[]; fixWhy: string }

const SRP_ROWS: [string, string, string, string, string, string, string][] = [
  ["Invoice", "calculate_total", "save_to_database", "print_as_pdf", "billing rules", "database storage", "PDF formatting"],
  ["Report", "compute_totals", "format_as_html", "email_to_manager", "calculations", "HTML formatting", "email delivery"],
  ["Order", "add_item", "charge_credit_card", "render_receipt_html", "cart rules", "payment processing", "receipt formatting"],
  ["Employee", "calculate_salary", "save_to_db", "generate_payslip_pdf", "pay rules", "database storage", "PDF formatting"],
  ["SensorReading", "convert_to_celsius", "write_to_csv_file", "draw_line_chart", "unit conversion", "file storage", "chart drawing"],
  ["UserAccount", "change_password", "send_welcome_sms", "write_audit_log_file", "account rules", "SMS delivery", "file logging"],
  ["Circle", "area", "save_to_json_file", "draw_on_screen", "geometry", "file storage", "screen drawing"],
  ["Product", "apply_discount", "save_to_database", "export_to_csv", "pricing rules", "database storage", "CSV export"],
];
const srp = SRP_ROWS.map(([c, m1, m2, m3, d1, d2, d3]): Scenario => ({
  p: "srp",
  prose: `A class ${c} has three methods: ${m1}(), ${m2}() and ${m3}().`,
  code: py(`class ${c}:`, `    def ${m1}(self): ...`, `    def ${m2}(self): ...`, `    def ${m3}(self): ...`),
  why: `${c} mixes ${d1}, ${d2} and ${d3}, so it has several unrelated reasons to change. That breaks the Single Responsibility Principle.`,
  fix: `Keep ${m1}() in ${c} and move ${m2}() and ${m3}() into their own classes`,
  badFixes: [
    `Make all of ${c}'s methods static`,
    `Add a mode flag to ${c} that picks which method runs`,
    `Rename ${c} to ${c}Manager so the name covers all three jobs`,
    `Add comments explaining what each method does`,
  ],
  fixWhy: `Moving ${d2} and ${d3} into their own classes leaves ${c} with a single reason to change (${d1}).`,
}));

const OCP_ROWS: [string, string, string, string, [string, string, string], string, string][] = [
  ["PaymentProcessor", "pay", "method", "amount", ["card", "upi", "netbanking"], "wallet", "PaymentMethod"],
  ["AreaCalculator", "area", "kind", "size", ["circle", "square", "triangle"], "hexagon", "Shape"],
  ["Notifier", "send", "channel", "message", ["email", "sms", "push"], "whatsapp", "Channel"],
  ["ReportExporter", "export", "fmt", "report", ["csv", "json", "pdf"], "excel", "Exporter"],
  ["ShippingCost", "calculate", "carrier", "parcel", ["courier", "post", "same_day"], "drone", "ShippingMethod"],
  ["DiscountEngine", "apply", "rule", "cart", ["percent", "flat", "buy2get1"], "loyalty", "DiscountRule"],
  ["FareCalculator", "fare", "ride_type", "km", ["auto", "mini", "sedan"], "suv", "RideType"],
  ["SensorReader", "read", "sensor_type", "port", ["temperature", "humidity", "pressure"], "co2", "Sensor"],
];
const ocp = OCP_ROWS.map(([c, m, param, arg, [k1, k2, k3], nk, iface]): Scenario => ({
  p: "ocp",
  prose: `${c}.${m}() uses an if/elif chain on ${param} ("${k1}", "${k2}", "${k3}"). Every time a new value such as "${nk}" is added, someone edits ${m}() again.`,
  code: py(
    `class ${c}:`,
    `    def ${m}(self, ${param}, ${arg}):`,
    `        if ${param} == "${k1}":`,
    `            ...`,
    `        elif ${param} == "${k2}":`,
    `            ...`,
    `        elif ${param} == "${k3}":`,
    `            ...`,
    `# Adding "${nk}" means editing ${m}() again.`,
  ),
  why: `${c}.${m}() must be edited for every new ${param}, so it is not closed for modification. That breaks the Open/Closed Principle.`,
  fix: `Create ${an(iface)} interface with one class per ${param}, so adding "${nk}" means adding a class, not editing ${m}()`,
  badFixes: [
    `Add another elif branch for "${nk}"`,
    `Move the if/elif chain into a helper function that ${m}() calls`,
    `Replace the if/elif chain with a match statement on ${param}`,
    `Make ${m}() a static method`,
  ],
  fixWhy: `With one ${iface} class per ${param}, new behaviour is added by writing a new class; ${m}() stays closed for modification.`,
}));

const LSP_ROWS: { base: string; sub: string; m: string; promise: string; breaks: string; code: string[] }[] = [
  { base: "Rectangle", sub: "Square", m: "set_width", promise: "changes only the width", breaks: "also changes the height",
    code: ["class Rectangle:", "    def set_width(self, w):", "        self.w = w", "    def set_height(self, h):", "        self.h = h", "", "class Square(Rectangle):", "    def set_width(self, w):", "        self.w = self.h = w", "    def set_height(self, h):", "        self.w = self.h = h"] },
  { base: "Account", sub: "FixedDepositAccount", m: "withdraw", promise: "allows any amount up to the balance", breaks: "always raises an error",
    code: ["class Account:", "    def withdraw(self, amount):", "        if amount > self.balance:", "            raise ValueError(\"insufficient funds\")", "        self.balance -= amount", "", "class FixedDepositAccount(Account):", "    def withdraw(self, amount):", "        raise RuntimeError(\"withdrawals not allowed\")"] },
  { base: "TextFile", sub: "ReadOnlyFile", m: "write", promise: "saves the text so a later read() returns it", breaks: "silently ignores the text",
    code: ["class TextFile:", "    def write(self, text):", "        self.content = text", "    def read(self):", "        return self.content", "", "class ReadOnlyFile(TextFile):", "    def write(self, text):", "        pass  # ignores the text"] },
  { base: "Thermometer", sub: "FahrenheitThermometer", m: "read", promise: "returns degrees Celsius", breaks: "returns degrees Fahrenheit",
    code: ["class Thermometer:", "    def read(self):", "        \"\"\"Returns degrees Celsius.\"\"\"", "        return self.sensor.value()", "", "class FahrenheitThermometer(Thermometer):", "    def read(self):", "        return self.sensor.value() * 9 / 5 + 32"] },
  { base: "Cache", sub: "StrictCache", m: "get", promise: "returns None when the key is missing", breaks: "raises KeyError instead",
    code: ["class Cache:", "    def get(self, key):", "        \"\"\"Returns None if key is missing.\"\"\"", "        return self.data.get(key)", "", "class StrictCache(Cache):", "    def get(self, key):", "        return self.data[key]  # KeyError if missing"] },
  { base: "Payment", sub: "GiftCardPayment", m: "refund", promise: "accepts any amount up to what was paid", breaks: "rejects anything but a full refund",
    code: ["class Payment:", "    def refund(self, amount):", "        \"\"\"Any amount up to self.paid.\"\"\"", "        self.gateway.refund(amount)", "", "class GiftCardPayment(Payment):", "    def refund(self, amount):", "        if amount != self.paid:", "            raise ValueError(\"full refunds only\")", "        self.gateway.refund(amount)"] },
  { base: "Discount", sub: "SurchargeDiscount", m: "percent", promise: "returns a value from 0 to 100", breaks: "returns a negative number",
    code: ["class Discount:", "    def percent(self):", "        \"\"\"Returns a value from 0 to 100.\"\"\"", "        return 10", "", "class SurchargeDiscount(Discount):", "    def percent(self):", "        return -5  # adds a fee instead"] },
  { base: "Sorter", sub: "ReverseSorter", m: "sort", promise: "returns the items in ascending order", breaks: "returns them in descending order",
    code: ["class Sorter:", "    def sort(self, items):", "        \"\"\"Returns items in ascending order.\"\"\"", "        return sorted(items)", "", "class ReverseSorter(Sorter):", "    def sort(self, items):", "        return sorted(items, reverse=True)"] },
];
const lsp = LSP_ROWS.map(({ base, sub, m, promise, breaks, code }): Scenario => ({
  p: "lsp",
  prose: `Code written for ${base} relies on ${base}.${m}() that ${promise}. ${sub} extends ${base}, but its ${m}() ${breaks}, so that code fails when handed ${an(sub)}.`,
  code: py(...code),
  why: `Code that works with ${an(base)} must also work with ${an(sub)}, but ${sub}.${m}() ${breaks}. It is not a safe substitute, which breaks the Liskov Substitution Principle.`,
  fix: `Make ${sub}.${m}() keep every promise ${base}.${m}() makes, or stop making ${sub} a subclass of ${base}`,
  badFixes: [
    `Have callers check isinstance(obj, ${sub}) before calling ${m}()`,
    `Wrap every call to ${m}() in try/except and ignore errors`,
    `Add a comment to ${base} warning that ${sub} behaves differently`,
  ],
  fixWhy: `A subclass must honour its base class's contract. If ${sub} cannot, it should not be ${an(base)}.`,
}));

const ISP_ROWS: [string, string, string, string, string][] = [
  ["Machine", "print_doc", "scan", "fax", "SimplePrinter"],
  ["Worker", "work", "eat", "sleep", "RobotWorker"],
  ["Vehicle", "drive", "fly", "sail", "Car"],
  ["SmartDevice", "play_music", "make_call", "take_photo", "BluetoothSpeaker"],
  ["Repository", "read", "write", "delete", "ReportViewer"],
  ["Notifier", "send_email", "send_sms", "send_push", "EmailService"],
  ["StaffMember", "calculate_pay", "approve_leave", "review_team", "Intern"],
  ["MediaPlayer", "play_audio", "play_video", "show_subtitles", "PodcastPlayer"],
];
const isp = ISP_ROWS.map(([i, a, b, c, cls]): Scenario => ({
  p: "isp",
  prose: `Interface ${i} declares ${a}(), ${b}() and ${c}(). Class ${cls} only needs ${a}(), but must still implement ${b}() and ${c}(), so it makes them raise NotImplementedError.`,
  code: py(
    `class ${i}(ABC):`,
    `    @abstractmethod`,
    `    def ${a}(self): ...`,
    `    @abstractmethod`,
    `    def ${b}(self): ...`,
    `    @abstractmethod`,
    `    def ${c}(self): ...`,
    ``,
    `class ${cls}(${i}):`,
    `    def ${a}(self): print("ok")`,
    `    def ${b}(self): raise NotImplementedError`,
    `    def ${c}(self): raise NotImplementedError`,
  ),
  why: `${cls} is forced to depend on ${b}() and ${c}(), which it never uses. That breaks the Interface Segregation Principle.`,
  fix: `Split ${i} into smaller interfaces so ${cls} implements only the one with ${a}()`,
  badFixes: [
    `Have ${cls} implement ${b}() and ${c}() with pass so nothing is raised`,
    `Add a supports_${b}() method to ${i} and check it before every call`,
    `Turn ${i} into a base class whose methods all raise NotImplementedError by default`,
  ],
  fixWhy: `Small, focused interfaces mean ${cls} depends only on ${a}(), the method it actually uses.`,
}));

const DIP_ROWS: [string, string, string, string, string, string][] = [
  ["OrderService", "db", "MySqlDatabase", "place(self, order)", "self.db.insert(\"orders\", order)", "Database"],
  ["NotificationService", "mailer", "SmtpEmailClient", "notify(self, user, text)", "self.mailer.send(user.email, text)", "MessageSender"],
  ["ReportService", "writer", "PdfFileWriter", "publish(self, report)", "self.writer.write(report)", "ReportWriter"],
  ["PaymentService", "gateway", "AcmePayHttpClient", "charge(self, amount)", "self.gateway.post_charge(amount)", "PaymentGateway"],
  ["WeatherWidget", "api", "HttpWeatherClient", "refresh(self, city)", "self.temp = self.api.fetch(city)", "WeatherSource"],
  ["SensorMonitor", "logger", "FileLogger", "check(self, reading)", "self.logger.write(reading)", "Logger"],
  ["UserService", "repo", "PostgresUserTable", "register(self, user)", "self.repo.insert(user)", "UserRepository"],
  ["InvoiceService", "storage", "LocalDiskStorage", "archive(self, invoice)", "self.storage.save(invoice)", "Storage"],
];
const dip = DIP_ROWS.map(([svc, field, dep, sig, call, abs]): Scenario => ({
  p: "dip",
  prose: `${svc} creates ${an(dep)} inside its own constructor and calls it directly, so there is no way to give it a fake or a different ${abs} in tests.`,
  code: py(`class ${svc}:`, `    def __init__(self):`, `        self.${field} = ${dep}()`, ``, `    def ${sig}:`, `        ${call}`),
  why: `${svc} (high-level) depends directly on the concrete ${dep} (low-level) instead of an abstraction. That breaks the Dependency Inversion Principle.`,
  fix: `Define an abstract ${abs} and pass ${an(dep)} (or any other ${abs}) into ${svc}'s constructor`,
  badFixes: [
    `Make ${dep} a subclass of ${svc}`,
    `Store the ${dep} in a global variable that ${svc} reads`,
    `Copy ${dep}'s code into ${svc}`,
    `Make ${dep}'s methods static and call them directly`,
  ],
  fixWhy: `Depending on an abstract ${abs} that is passed in lets ${svc} work with any implementation, including a fake in tests.`,
}));

const SOLID: Scenario[] = [...srp, ...ocp, ...lsp, ...isp, ...dip];
const VIOL_Q = ["Which SOLID principle does this design break?", "Which SOLID principle is most clearly violated?"];
const FIX_Q = ["Which change best fixes this design?", "What is the best way to improve this design?"];
const scenarioStem = (s: Scenario, form: number, q: string) => (form === 0 ? `${s.prose} ${q}` : `${q}\n${s.code}`);

const solidViolation: DsaFamily = {
  id: "solid-violation",
  make(r) {
    const si = idx(r, SOLID.length), form = idx(r, 2), qi = idx(r, VIOL_Q.length);
    const s = SOLID[si];
    const pool = PRINCIPLES.filter((p) => p !== s.p && !P_EXCLUDE[s.p].includes(p));
    return {
      stem: scenarioStem(s, form, VIOL_Q[qi]),
      correct: P_NAME[s.p],
      distractors: r.shuffle(pool).map((p) => P_NAME[p]),
      explanation: s.why,
      tags: ["lld", "solid", s.p],
      signature: `solid-violation|${si}|${form}|${qi}`,
    };
  },
};

const solidFix: DsaFamily = {
  id: "solid-fix",
  make(r) {
    const si = idx(r, SOLID.length), form = idx(r, 2), qi = idx(r, FIX_Q.length);
    const s = SOLID[si];
    return {
      stem: scenarioStem(s, form, FIX_Q[qi]),
      correct: s.fix,
      distractors: r.shuffle(s.badFixes),
      explanation: s.fixWhy,
      tags: ["lld", "solid", s.p],
      signature: `solid-fix|${si}|${form}|${qi}`,
    };
  },
};

// ---------------------------------------------------------------- Relationships

type Rel = "comp" | "agg" | "inh" | "dep";
const REL_NAME: Record<Rel, string> = { comp: "Composition", agg: "Aggregation", inh: "Inheritance", dep: "Dependency" };
const RELS: Rel[] = ["comp", "agg", "inh", "dep"];
// [first, second, method, op]: comp/agg = whole, part; inh = child, parent; dep = user, used.
const REL_PAIRS: Record<Rel, [string, string, string?, string?][]> = {
  comp: [["House", "Room"], ["Order", "OrderLine"], ["Invoice", "LineItem"], ["Book", "Page"], ["Building", "Floor"],
    ["ChessBoard", "Square"], ["Human", "Heart"], ["Window", "TitleBar"], ["Survey", "Question"], ["Recipe", "Step"]],
  agg: [["Team", "Player"], ["Library", "Book"], ["Department", "Employee"], ["Playlist", "Song"], ["Classroom", "Student"],
    ["Garage", "Car"], ["Fleet", "Truck"], ["Club", "Member"], ["Album", "Photo"], ["Warehouse", "Pallet"]],
  inh: [["Dog", "Animal"], ["SavingsAccount", "Account"], ["Circle", "Shape"], ["Truck", "Vehicle"], ["PdfDocument", "Document"],
    ["CardPayment", "Payment"], ["EmailNotification", "Notification"], ["Sedan", "Car"], ["Manager", "Employee"], ["AdminUser", "User"]],
  dep: [["OrderService", "Logger", "place_order", "log"], ["Checkout", "TaxCalculator", "total", "tax_for"],
    ["InvoiceMailer", "PdfRenderer", "send", "render"], ["ReportJob", "Clock", "run", "now"], ["Cashier", "BarcodeScanner", "bill", "scan"],
    ["Chef", "Knife", "prepare", "cut"], ["Validator", "RegexPattern", "check", "match"], ["Student", "Calculator", "solve", "add"],
    ["Translator", "Dictionary", "translate", "lookup"], ["Uploader", "Compressor", "upload", "compress"]],
};

const relKindStem = (k: Rel, w: number, a: string, b: string, m = "", op = ""): string => {
  const v = snake(b), vs = `${snake(b)}s`;
  const T: Record<Rel, string[]> = {
    comp: [
      `${An(a)} creates its own ${b}s, and they are destroyed when the ${a} is destroyed; ${an(b)} never moves to another ${a}. What is the relationship between ${a} and ${b}?`,
      `${b}s exist only as part of one ${a}: the ${a} makes them itself and no other object keeps them. Which relationship is this?`,
      `Which relationship between ${a} and ${b} does this code show?\n` +
        py(`class ${a}:`, `    def __init__(self):`, `        # made here, never shared`, `        self._${vs} = [${b}(), ${b}()]`),
      `Deleting ${an(a)} must also delete all of its ${b}s, which have no meaning on their own. Which relationship should connect ${a} and ${b}?`,
    ],
    agg: [
      `${An(a)} keeps a list of ${b}s that were created elsewhere; if the ${a} is deleted, the ${b}s still exist. What is the relationship between ${a} and ${b}?`,
      `${An(b)} can be removed from one ${a} and added to another, and it lives on after its ${a} is gone. Which relationship is this?`,
      `Which relationship between ${a} and ${b} does this code show?\n` +
        py(`class ${a}:`, `    def __init__(self, ${vs}):`, `        self.${vs} = ${vs}  # created elsewhere`, ``, `${vs} = [${b}(), ${b}()]`, `${snake(a)} = ${a}(${vs})`),
      `${b}s are passed into ${an(a)} from outside and are not deleted with it. Which relationship should connect ${a} and ${b}?`,
    ],
    inh: [
      `Every ${a} is a kind of ${b}: it has all of ${b}'s data and behaviour plus a little more, and can be used anywhere ${an(b)} is expected. What is the relationship between ${a} and ${b}?`,
      `${a} reuses ${b}'s methods, adds its own, and code written for ${b} works when given ${an(a)}. Which relationship is this?`,
      `Which relationship between ${a} and ${b} does this code show?\n` +
        py(`class ${a}(${b}):`, `    def describe(self):`, `        return "${a}: " + super().describe()`),
      `In the domain, every ${a} is ${an(b)} with a few extra details. Which relationship should connect ${a} and ${b}?`,
    ],
    dep: [
      `${An(a)}'s ${m}() method receives ${an(b)} as a parameter, uses it during that call, and does not keep it in a field. What is the relationship between ${a} and ${b}?`,
      `${a} uses ${an(b)} only inside one method, where it is passed in; ${a} stores no reference to it. Which relationship is this?`,
      `Which relationship between ${a} and ${b} does this code show?\n` +
        py(`class ${a}:`, `    def ${m}(self, item, ${v}):`, `        return ${v}.${op}(item)`),
      `${a} needs ${an(b)} only while ${m}() runs; the caller passes it in each time. Which relationship should connect ${a} and ${b}?`,
    ],
  };
  return T[k][w];
};
const relWhy = (k: Rel, a: string, b: string) =>
  ({
    comp: `The ${b}s are created and owned by the ${a} and share its lifetime. That strong "has-a" is composition.`,
    agg: `The ${a} has ${b}s, but they are created elsewhere and outlive it. That weak "has-a" is aggregation.`,
    inh: `${An(a)} is ${an(b)} and can stand in for one. That "is-a" relationship is inheritance.`,
    dep: `${a} only uses ${an(b)} for one call and keeps no reference. That "uses-a" relationship is a dependency.`,
  })[k];

const relationshipKind: DsaFamily = {
  id: "relationship-kind",
  make(r) {
    const k = RELS[idx(r, 4)], pi = idx(r, REL_PAIRS[k].length), w = idx(r, 4);
    const [a, b, m, op] = REL_PAIRS[k][pi];
    return {
      stem: relKindStem(k, w, a, b, m, op),
      correct: REL_NAME[k],
      distractors: r.shuffle(RELS.filter((x) => x !== k)).map((x) => REL_NAME[x]),
      explanation: relWhy(k, a, b),
      tags: ["lld", "relationships", REL_NAME[k].toLowerCase()],
      signature: `relationship-kind|${k}|${pi}|${w}`,
    };
  },
};

const relFacts = (k: Rel, a: string, b: string, m: string): string[] =>
  ({
    comp: [
      `${An(b)} only makes sense as part of one ${a}; when the ${a} is deleted, its ${b}s go too.`,
      `Each ${a} builds its own ${b}s, and nothing outside the ${a} ever holds them.`,
      `${b}s are never shared between ${a}s and cannot outlive their ${a}.`,
      `When ${an(a)} is created it makes its ${b}s, and when it is destroyed they are destroyed with it.`,
    ],
    agg: [
      `${b}s already exist before they are added to ${an(a)}, and they survive if the ${a} is deleted.`,
      `${An(b)} can move from one ${a} to another and exists on its own.`,
      `${An(a)} groups ${b}s that are created and managed elsewhere.`,
      `Removing ${an(a)} must not delete its ${b}s; the ${a} only groups them.`,
    ],
    inh: [
      `Every ${a} is ${an(b)} and must work anywhere ${an(b)} is used.`,
      `${An(a)} is a special kind of ${b} that adds a few details of its own.`,
      `${a} should reuse all of ${b}'s behaviour and be usable as ${an(b)}.`,
      `Code that handles any ${b} must also handle ${an(a)} without changes.`,
    ],
    dep: [
      `${a} needs ${an(b)} only during ${m}(), and the caller provides it each time.`,
      `${a} uses ${an(b)} briefly inside ${m}() and never keeps it.`,
      `${a}.${m}() works with whatever ${b} it is given for that one call.`,
      `${a} has no ${b} field; it only calls ${an(b)} handed to ${m}().`,
    ],
  })[k];
const relCode = (k: Rel, a: string, b: string) =>
  ({
    comp: `${a} creates its own ${b} objects in its constructor and keeps them private`,
    agg: `${a} receives existing ${b} objects from outside and keeps a list of them`,
    inh: `class ${a}(${b}): ${a} extends ${b}`,
    dep: `${a} takes ${an(b)} as a method parameter and does not store it`,
  })[k];

const relationshipCode: DsaFamily = {
  id: "relationship-code",
  make(r) {
    const k = RELS[idx(r, 4)], pi = idx(r, REL_PAIRS[k].length), w = idx(r, 4);
    const [a, b, m = ""] = REL_PAIRS[k][pi];
    return {
      stem: `${relFacts(k, a, b, m)[w]} Which design fits best?`,
      correct: relCode(k, a, b),
      distractors: r.shuffle(RELS.filter((x) => x !== k)).map((x) => relCode(x, a, b)),
      explanation: relWhy(k, a, b),
      tags: ["lld", "relationships", REL_NAME[k].toLowerCase()],
      signature: `relationship-code|${k}|${pi}|${w}`,
    };
  },
};

// ---------------------------------------------------------------- Multiplicity

type Mult = "11" | "1n" | "nm";
const MULT_ROWS: [string, string, Mult, string][] = [
  ["Citizen", "NationalIdCard", "11", "Each citizen holds exactly one national ID card, and each card is issued to exactly one citizen."],
  ["User", "Profile", "11", "Every user has exactly one profile, and every profile belongs to exactly one user."],
  ["Order", "Invoice", "11", "Each order produces exactly one invoice, and each invoice is for exactly one order."],
  ["ParkingSpot", "OccupancySensor", "11", "Each parking spot has one occupancy sensor, and each sensor watches exactly one spot."],
  ["Employee", "Locker", "11", "The office gives each employee exactly one locker, and each locker is assigned to exactly one employee."],
  ["Car", "RegistrationPlate", "11", "Each car carries exactly one registration plate, and each plate is issued to exactly one car."],
  ["Country", "NationalFlag", "11", "Each country has exactly one national flag, and each national flag stands for exactly one country."],
  ["Customer", "Order", "1n", "A customer can place many orders, but each order is placed by exactly one customer."],
  ["Department", "Employee", "1n", "A department has many employees, and each employee works in exactly one department."],
  ["ParkingLot", "ParkingSpot", "1n", "A parking lot contains many spots, and each spot belongs to exactly one lot."],
  ["Post", "Comment", "1n", "A post can have many comments, and each comment is on exactly one post."],
  ["Bank", "Branch", "1n", "A bank runs many branches, and each branch belongs to exactly one bank."],
  ["VendingMachine", "Slot", "1n", "A vending machine has many slots, and each slot is part of exactly one machine."],
  ["Member", "Loan", "1n", "A library member can have many loans, and each loan is for exactly one member."],
  ["Building", "Elevator", "1n", "A building has several elevators, and each elevator is in exactly one building."],
  ["Driver", "Trip", "1n", "A driver completes many trips, and each trip is driven by exactly one driver."],
  ["Student", "Course", "nm", "A student enrols in many courses, and each course has many students."],
  ["Actor", "Movie", "nm", "An actor appears in many movies, and each movie has many actors."],
  ["Doctor", "Patient", "nm", "A doctor sees many patients, and a patient may see many doctors."],
  ["Article", "Tag", "nm", "An article can carry many tags, and each tag can be on many articles."],
  ["User", "Group", "nm", "A user can join many groups, and each group has many users."],
  ["Recipe", "Ingredient", "nm", "A recipe uses many ingredients, and an ingredient appears in many recipes."],
  ["Passenger", "Flight", "nm", "A passenger can take many flights, and each flight carries many passengers."],
  ["Order", "Product", "nm", "An order contains many products, and a product appears in many orders."],
];
const MULT_Q = [
  (f: string, x: string, y: string) => `${f} What is the multiplicity from ${x} to ${y}?`,
  (f: string, x: string, y: string) => `${f} How should the ${x}–${y} relationship be modelled?`,
  (f: string, x: string, y: string) => `Design note: ${f} Which multiplicity describes ${x} to ${y}?`,
  (f: string, x: string, y: string) => `${f} Pick the multiplicity between ${x} and ${y}.`,
];

const multiplicity: DsaFamily = {
  id: "multiplicity",
  make(r) {
    const ri = idx(r, MULT_ROWS.length), flip = idx(r, 2), qi = idx(r, MULT_Q.length);
    const [a, b, kind, fact] = MULT_ROWS[ri];
    const [x, y] = flip ? [b, a] : [a, b];
    const opt = {
      "1-1": `One ${x} to one ${y}`,
      "1-n": `One ${x} to many ${y} objects`,
      "n-1": `Many ${x} objects to one ${y}`,
      "n-n": `Many ${x} objects to many ${y} objects`,
    };
    const key = kind === "11" ? "1-1" : kind === "nm" ? "n-n" : flip ? "n-1" : "1-n";
    return {
      stem: MULT_Q[qi](fact, x, y),
      correct: opt[key],
      distractors: r.shuffle(Object.entries(opt).filter(([k2]) => k2 !== key).map(([, v]) => v)),
      explanation: `${fact} So the answer is: ${opt[key]}.`,
      tags: ["lld", "multiplicity"],
      signature: `multiplicity|${ri}|${flip}|${qi}`,
    };
  },
};

// ---------------------------------------------------------------- Design patterns

type Pat = "Strategy" | "Observer" | "Factory" | "Singleton" | "Decorator" | "Adapter" | "State" | "Builder" | "Command" | "Template Method";
const PATTERNS: Pat[] = ["Strategy", "Observer", "Factory", "Singleton", "Decorator", "Adapter", "State", "Builder", "Command", "Template Method"];
// Patterns close enough that a sketch or requirement could be argued either way are never offered together.
const PAT_EXCLUDE: Partial<Record<Pat, Pat[]>> = {
  Strategy: ["State", "Command", "Template Method"],
  State: ["Strategy"],
  Command: ["Strategy"],
  "Template Method": ["Strategy"],
  Factory: ["Builder"],
  Builder: ["Factory"],
  Decorator: ["Adapter"],
  Adapter: ["Decorator"],
};
const patDistractors = (r: Rng, p: Pat) => r.shuffle(PATTERNS.filter((x) => x !== p && !(PAT_EXCLUDE[p] ?? []).includes(x)));
const patTag = (p: Pat) => p.toLowerCase().replace(" ", "-");
const PAT_WHY: Record<Pat, string> = {
  Strategy: "Interchangeable algorithms sit behind one interface and the caller picks one at runtime. That is the Strategy pattern.",
  Observer: "Subscribers register with a subject and are notified automatically when it changes. That is the Observer pattern.",
  Factory: "One place decides which concrete class to create, and callers only see the common interface. That is the Factory pattern.",
  Singleton: "The class allows exactly one instance and gives everyone access to that same object. That is the Singleton pattern.",
  Decorator: "Wrappers with the same interface add behaviour at runtime and can be stacked. That is the Decorator pattern.",
  Adapter: "A class converts an existing interface you cannot change into the one your code expects. That is the Adapter pattern.",
  State: "The object delegates to a state object and swaps it as its state changes, so each state's behaviour lives in its own class. That is the State pattern.",
  Builder: "A complex object is assembled step by step and produced by a final build() call. That is the Builder pattern.",
  Command: "Each action is an object with execute() (and often undo()), so it can be stored, queued or undone. That is the Command pattern.",
  "Template Method": "A base class fixes the order of steps and subclasses fill in only the steps that differ. That is the Template Method pattern.",
};

const PAT_REQS: [Pat, string][] = [
  ["Strategy", "A checkout must apply one of several discount rules (festive 10% off, flat Rs 100 off, buy-2-get-1), chosen at runtime, and new rules are added often."],
  ["Strategy", "A maps app computes routes by car, by bike or on foot; the user picks the mode, and each mode is a different routing algorithm behind the same interface."],
  ["Strategy", "A file uploader can compress with zip, gzip or lz4, chosen per upload, and the uploader must not change when a new compression algorithm is added."],
  ["Strategy", "A ride app calculates fares with interchangeable pricing algorithms (normal, surge, flat airport rate) that the caller picks at runtime."],
  ["Strategy", "A report can be sorted with quicksort, mergesort or a custom ranking; the caller passes in the sorting algorithm it wants."],
  ["Observer", "When a stock's price changes, every dashboard, alert service and logger that registered interest must be told automatically, and new listeners can sign up at any time."],
  ["Observer", "When an order's status changes, the email, SMS and analytics services that subscribed must all be notified, without the Order class knowing their concrete types."],
  ["Observer", "A weather station publishes new readings; any number of displays can subscribe and unsubscribe, and each must update whenever a reading arrives."],
  ["Observer", "A chat room must push each new message to every member currently subscribed to it."],
  ["Observer", "A video channel must alert all of its subscribers whenever a new video is uploaded."],
  ["Observer", "In a spreadsheet, when a cell's value changes, every chart that registered for that cell must redraw automatically."],
  ["Factory", "Code must create the right notification sender (Email, SMS or Push) from a channel name read from config, and callers must not use the concrete class names."],
  ["Factory", "A document editor opens files and must create a PdfDocument, WordDocument or TextDocument based on the file extension, keeping that choice in one place."],
  ["Factory", "A game spawns enemies: given a level name it must return a Goblin, Orc or Dragon, and callers only work with the Enemy interface."],
  ["Factory", "A logistics app must create a Truck, Ship or Drone transport object depending on the delivery type, without `if type == ...` construction code spread across the app."],
  ["Factory", "A payment module receives the string 'card', 'upi' or 'wallet' and must hand back the matching processor object; callers never construct processors directly."],
  ["Factory", "A parser library must return a JsonParser, CsvParser or XmlParser for a given file type, so callers just ask for a Parser."],
  ["Singleton", "The app must have exactly one configuration object, loaded once at start-up, and every module must get that same instance."],
  ["Singleton", "There must be only one connection pool in the whole process, and every repository must share it through a single global access point."],
  ["Singleton", "A print spooler must exist as exactly one instance, and every part of the program must reach that same spooler."],
  ["Singleton", "A game needs exactly one GameSettings object shared by every screen; creating a second one must not be possible."],
  ["Singleton", "An app-wide lookup table of country codes must be created once, lazily, and every caller must get the same object."],
  ["Singleton", "The driver for the single attached card reader must allow only one instance to exist in the program."],
  ["Decorator", "Coffee orders can add milk, sugar, cream or extra shots in any combination; each add-on changes cost and description, without a subclass for every combination."],
  ["Decorator", "A data stream must be wrapped at runtime with optional encryption, compression and buffering, stacked in any order, each wrapper keeping the same Stream interface."],
  ["Decorator", "A text widget can optionally get a border, a scrollbar, or both, added at runtime by wrapping it, without changing the widget class."],
  ["Decorator", "A pizza starts plain; toppings such as cheese, olives and jalapenos are added by wrapping it, and each wrapper adds to the price."],
  ["Decorator", "An HTTP client must optionally gain logging, retry and caching by wrapping it in layers that all expose the same get() method."],
  ["Adapter", "Your app expects a PaymentGateway with pay(amount), but a new vendor's SDK only offers makeTransaction(paise, currency). You cannot change the SDK and want it to plug in as a PaymentGateway."],
  ["Adapter", "Your code calls logger.log(message), but the new third-party logging library only has write_entry(level, text). You need the library to fit your Logger interface without editing it."],
  ["Adapter", "A charting module expects a list of (x, y) points, but a legacy service you cannot change returns XML. You need a class that makes the legacy service look like what the chart expects."],
  ["Adapter", "A weather app expects get_temperature_celsius(), but the external API you must use only offers fetchTempF(). You need it to fit your existing interface."],
  ["Adapter", "Your media player calls play(filename). A licensed library for a new format only exposes decodeAndRender(stream), and neither side can be changed."],
  ["Adapter", "Old code calls draw(x1, y1, x2, y2) on a RectangleDrawer; a new graphics library only offers drawRect(x, y, width, height). You need a translator class between them."],
  ["State", "A vending machine behaves differently in Idle, HasCoin, Dispensing and SoldOut modes; every method is full of `if self.mode == ...` checks, and you want each mode's behaviour in its own class."],
  ["State", "A document moves through Draft, In Review and Published; publish() and edit() must act differently in each stage, and the document switches its behaviour object as it moves along."],
  ["State", "A network connection reacts to open(), close() and send() differently when Listening, Established or Closed, and changes its own behaviour when its status changes."],
  ["State", "An order's cancel() is allowed when Placed, charges a fee when Shipped and is refused when Delivered; you want the order to delegate to a different object for each status."],
  ["State", "A traffic light's next() moves Green to Yellow to Red, and each colour decides its own timing and successor; the light delegates to the current colour object."],
  ["State", "An audio player's play button starts playback when Stopped, pauses when Playing and resumes when Paused; you want each mode as its own class that the player switches between."],
  ["Builder", "A Pizza has 12 optional settings (size, crust, sauce, toppings, extra cheese...), and constructors with long parameter lists have become unreadable. You want to set only what you need, step by step, then call build()."],
  ["Builder", "An HTTP request has a URL plus many optional headers, query parameters, timeouts and a body; you want code like Request.new(url).header(...).timeout(5).build()."],
  ["Builder", "An SQL query object must be assembled step by step: pick columns, add where clauses, add an order by, set a limit, then produce the final query."],
  ["Builder", "A UserProfile has 3 required fields and 9 optional ones; you want to avoid many overloaded constructors and create it in readable steps."],
  ["Builder", "A PDF report is assembled piece by piece (title, header, tables, charts, footer) and only becomes a finished, unchangeable object at the end."],
  ["Builder", "A computer configurator sets CPU, RAM, storage, GPU and OS one step at a time, then produces the final Computer object."],
  ["Command", "A text editor must support undo and redo for typing, deleting and formatting, so each action is stored as an object that knows how to execute() and undo() itself."],
  ["Command", "A smart-home remote has buttons that can be assigned any action at runtime (light on, fan off, play music), and each press is recorded so it can be undone."],
  ["Command", "A job system must put requests into a queue as objects, run them later on a worker, and log each one so it can be replayed after a crash."],
  ["Command", "A drawing app keeps a history of user actions (move shape, change colour, delete) as objects so the user can undo the last few steps."],
  ["Command", "A game must record each player move as an object so moves can be replayed, undone, or sent over the network."],
  ["Command", "A teller app wraps each operation (deposit, withdraw, transfer) in an object with execute() and undo() so a supervisor can reverse a mistake."],
  ["Template Method", "Exporting to CSV, JSON and XML follows the same fixed steps: open file, write header, write rows, close. Only the header and rows steps differ, and the base class should own the order of steps."],
  ["Template Method", "Every data import runs read(), validate(), transform(), save() in that fixed order; subclasses for each source override only read() and transform()."],
  ["Template Method", "Making tea and making coffee share the steps boil water, brew, pour, add extras; a base class fixes the sequence and subclasses fill in brew() and add_extras()."],
  ["Template Method", "All payment flows run authenticate(), debit(), send_receipt() in an order defined once in a base class, while card and UPI subclasses implement only debit()."],
  ["Template Method", "A board game's turn always runs start_turn(), make_move(), end_turn() in a sequence fixed by the base class; chess and checkers subclasses override make_move() only."],
  ["Template Method", "Report generation always runs fetch_data(), format_body(), add_footer() from one generate() method in the base class; sales and inventory reports override only the steps that differ."],
];
const REQ_Q = [
  (q: string) => `Requirement: ${q} Which design pattern fits best?`,
  (q: string) => `${q} Which pattern should you use?`,
  (q: string) => `Which design pattern best meets this need? ${q}`,
];

const patternRequirement: DsaFamily = {
  id: "pattern-requirement",
  make(r) {
    const ri = idx(r, PAT_REQS.length), qi = idx(r, REQ_Q.length);
    const [p, req] = PAT_REQS[ri];
    return {
      stem: REQ_Q[qi](req),
      correct: p,
      distractors: patDistractors(r, p),
      explanation: PAT_WHY[p],
      tags: ["lld", "design-patterns", patTag(p)],
      signature: `pattern-requirement|${ri}|${qi}`,
    };
  },
};

const PAT_CODE: [Pat, string][] = [
  ...([
    ["Checkout", "discount", "final_price", "amount", "apply", "FestiveDiscount", "FlatDiscount"],
    ["Navigator", "routing", "plan", "trip", "find_route", "FastestRoute", "ShortestRoute"],
    ["FileSaver", "compressor", "save", "data", "compress", "ZipCompressor", "GzipCompressor"],
    ["FareCalculator", "pricing", "fare", "ride", "price", "NormalPricing", "SurgePricing"],
    ["ReportSorter", "algorithm", "sort", "rows", "run", "QuickSort", "MergeSort"],
    ["TaxCalculator", "rule", "tax", "invoice", "compute", "IndiaGst", "UsSalesTax"],
  ] as const).map(([c, f, m, a, op, A, B]): [Pat, string] => ["Strategy", py(
    `class ${c}:`, `    def __init__(self, ${f}):`, `        self.${f} = ${f}`, ``, `    def ${m}(self, ${a}):`, `        return self.${f}.${op}(${a})`,
    ``, `c = ${c}(${A}())`, `c.${f} = ${B}()  # swapped at runtime`)]),
  ...([
    ["Stock", "set_price", "price"], ["WeatherStation", "set_temperature", "temperature"], ["Order", "set_status", "status"],
    ["Channel", "publish_video", "latest_video"], ["Cell", "set_value", "value"], ["ScoreBoard", "set_score", "score"],
  ] as const).map(([c, s, f]): [Pat, string] => ["Observer", py(
    `class ${c}:`, `    def __init__(self):`, `        self._listeners = []`, ``, `    def subscribe(self, fn):`, `        self._listeners.append(fn)`,
    ``, `    def ${s}(self, value):`, `        self.${f} = value`, `        for fn in self._listeners:`, `            fn(value)`)]),
  ...([
    ["notifier", "channel", ["email", "EmailNotifier"], ["sms", "SmsNotifier"], ["push", "PushNotifier"]],
    ["shape", "name", ["circle", "Circle"], ["square", "Square"], ["triangle", "Triangle"]],
    ["document", "ext", ["pdf", "PdfDocument"], ["docx", "WordDocument"], ["txt", "TextDocument"]],
    ["enemy", "level", ["forest", "Goblin"], ["cave", "Orc"], ["volcano", "Dragon"]],
    ["transport", "mode", ["road", "Truck"], ["sea", "Ship"], ["air", "Drone"]],
    ["parser", "fmt", ["json", "JsonParser"], ["csv", "CsvParser"], ["xml", "XmlParser"]],
  ] as const).map(([k, p, [a, A], [b, B], [c, C]]): [Pat, string] => ["Factory", py(
    `def make_${k}(${p}):`, `    if ${p} == "${a}":`, `        return ${A}()`, `    if ${p} == "${b}":`, `        return ${B}()`,
    `    if ${p} == "${c}":`, `        return ${C}()`, `    raise ValueError(${p})`, ``, `${k} = make_${k}(config["${p}"])`)]),
  ...([
    ["AppConfig", "settings = load_settings()"], ["ConnectionPool", "connections = []"], ["Logger", "lines = []"],
    ["PrintSpooler", "jobs = []"], ["GameSettings", "volume = 50"], ["FeatureFlags", "flags = {}"],
  ] as const).map(([c, init]): [Pat, string] => ["Singleton", py(
    `class ${c}:`, `    _instance = None`, ``, `    def __new__(cls):`, `        if cls._instance is None:`,
    `            cls._instance = super().__new__(cls)`, `            cls._instance.${init}`, `        return cls._instance`,
    ``, `print(${c}() is ${c}())  # True`)]),
  ...([
    ["Coffee", "cost", "100", "WithMilk", "20"], ["Pizza", "price", "250", "ExtraCheese", "60"], ["Burger", "price", "150", "WithFries", "70"],
    ["Room", "rate", "3000", "WithBreakfast", "500"], ["Rental", "daily_rate", "1500", "WithGps", "200"], ["Plan", "monthly_fee", "499", "WithStreaming", "149"],
  ] as const).map(([c, m, v, w, add]): [Pat, string] => ["Decorator", py(
    `class ${c}:`, `    def ${m}(self):`, `        return ${v}`, ``, `class ${w}:`, `    def __init__(self, inner):`, `        self.inner = inner`,
    ``, `    def ${m}(self):`, `        return self.inner.${m}() + ${add}`, ``, `item = ${w}(${w}(${c}()))  # wrappers stack`)]),
  ...([
    ["PayFastSdk", "make_transaction(self, paise)", "PaymentGateway", "pay(self, rupees)", "self.vendor.make_transaction(rupees * 100)"],
    ["LogLibClient", "write_entry(self, level, text)", "Logger", "log(self, message)", "self.vendor.write_entry(\"INFO\", message)"],
    ["WeatherApi", "fetch_temp_f(self, city)", "Thermometer", "celsius(self, city)", "(self.vendor.fetch_temp_f(city) - 32) * 5 / 9"],
    ["LegacyXmlService", "get_xml(self)", "ChartSource", "points(self)", "parse_points(self.vendor.get_xml())"],
    ["NewGraphicsLib", "draw_rect(self, x, y, w, h)", "RectDrawer", "draw(self, x1, y1, x2, y2)", "self.vendor.draw_rect(x1, y1, x2 - x1, y2 - y1)"],
    ["SmsProviderSdk", "send_text(self, phone, body, sender_id)", "Notifier", "notify(self, user, msg)", "self.vendor.send_text(user.phone, msg, \"MYAPP\")"],
  ] as const).map(([v, vm, t, tm, ret]): [Pat, string] => ["Adapter", py(
    `class ${v}:  # third-party, cannot change`, `    def ${vm}: ...`, ``, `class ${v.replace(/Sdk|Client|Api|Service|Lib/, "")}To${t}(${t}):`,
    `    def __init__(self, vendor):`, `        self.vendor = vendor`, ``, `    def ${tm}:`, `        return ${ret}`)]),
  ...([
    ["VendingMachine", "insert_coin", "Idle", "HasCoin", "coin accepted"], ["AudioPlayer", "press_play", "Stopped", "Playing", "start playback"],
    ["TrafficLight", "next", "Green", "Yellow", "switch to yellow"], ["Document", "submit", "Draft", "InReview", "sent for review"],
    ["Order", "advance", "Placed", "Shipped", "order shipped"], ["Turnstile", "insert_coin", "Locked", "Unlocked", "unlocked"],
  ] as const).map(([c, a, s1, s2, msg]): [Pat, string] => ["State", py(
    `class ${c}:`, `    def __init__(self):`, `        self.state = ${s1}()`, ``, `    def ${a}(self):`, `        self.state = self.state.${a}(self)`,
    ``, `class ${s1}:`, `    def ${a}(self, ctx):`, `        print("${msg}")`, `        return ${s2}()`)]),
  ...([
    ["Pizza", "size", "\"large\"", "crust", "\"thin\""], ["HttpRequest", "url", "\"/orders\"", "timeout", "5"], ["Query", "table", "\"users\"", "limit", "10"],
    ["User", "name", "\"Asha\"", "city", "\"Pune\""], ["Computer", "cpu", "\"i7\"", "ram_gb", "16"], ["Report", "title", "\"Q3\"", "footer", "\"Confidential\""],
  ] as const).map(([p, s1, v1, s2, v2]): [Pat, string] => ["Builder", py(
    `class ${p}Builder:`, `    def __init__(self):`, `        self._parts = {}`, ``, `    def ${s1}(self, v):`, `        self._parts["${s1}"] = v`, `        return self`,
    `    # ${s2}() and others look the same`, `    def build(self):`, `        return ${p}(**self._parts)`, ``, `x = ${p}Builder().${s1}(${v1}).${s2}(${v2}).build()`)]),
  ...([
    ["AddTextCommand", "doc", "text", "insert", "remove"], ["DepositCommand", "account", "amount", "deposit", "withdraw"],
    ["MoveShapeCommand", "shape", "offset", "move_by", "move_back"], ["DimLightCommand", "light", "level", "dim", "undim"],
    ["AddItemCommand", "cart", "item", "add", "remove"], ["ApplyFilterCommand", "image", "filter", "apply", "revert"],
  ] as const).map(([c, rcv, arg, d, u]): [Pat, string] => ["Command", py(
    `class ${c}:`, `    def __init__(self, ${rcv}, ${arg}):`, `        self.${rcv}, self.${arg} = ${rcv}, ${arg}`, ``, `    def execute(self):`,
    `        self.${rcv}.${d}(self.${arg})`, ``, `    def undo(self):`, `        self.${rcv}.${u}(self.${arg})`, ``, `history.append(cmd); cmd.execute()`)]),
  ...([
    ["DataExporter", "export", "open_file", "write_header", "write_rows", "CsvExporter"], ["Beverage", "prepare", "boil_water", "brew", "add_extras", "Tea"],
    ["DataImporter", "run", "connect", "read", "transform", "ApiImporter"], ["BoardGame", "play_turn", "start_turn", "make_move", "end_turn", "Chess"],
    ["ReportGenerator", "generate", "fetch_data", "format_body", "add_footer", "SalesReport"], ["PaymentFlow", "process", "authenticate", "debit", "send_receipt", "UpiPayment"],
  ] as const).map(([b, tm, s1, s2, s3, sub]): [Pat, string] => ["Template Method", py(
    `class ${b}:`, `    def ${tm}(self):  # fixed order`, `        self.${s1}()`, `        self.${s2}()`, `        self.${s3}()`, ``,
    `    def ${s1}(self): print("common step")`, `    def ${s2}(self): raise NotImplementedError`, `    def ${s3}(self): raise NotImplementedError`,
    ``, `class ${sub}(${b}):`, `    def ${s2}(self): ...`, `    def ${s3}(self): ...`)]),
];
const CODE_Q = ["Which design pattern does this code use?", "Which pattern is shown in this sketch?", "Name the design pattern this code follows."];

const patternCode: DsaFamily = {
  id: "pattern-code",
  make(r) {
    const ci = idx(r, PAT_CODE.length), qi = idx(r, CODE_Q.length);
    const [p, code] = PAT_CODE[ci];
    return {
      stem: `${CODE_Q[qi]}\n${code}`,
      correct: p,
      distractors: patDistractors(r, p),
      explanation: PAT_WHY[p],
      tags: ["lld", "design-patterns", patTag(p)],
      signature: `pattern-code|${ci}|${qi}`,
    };
  },
};

// ---------------------------------------------------------------- Data structures for small designs

const DS_ROWS: { tag: string; req: (d: string[]) => string; dom: string[][]; ok: string; bad: string[] }[] = [
  { tag: "lru-cache", req: ([d]) => `A cache of ${d} must support get and put in O(1) time and, when full, evict the least recently used entry.`,
    dom: [["user sessions"], ["product pages"], ["image thumbnails"], ["DNS lookups"], ["API responses"]],
    ok: "Hash map + doubly linked list", bad: ["A single array scanned on every get", "A stack of entries", "A sorted array of keys", "A trie of keys"] },
  { tag: "undo-redo", req: ([d]) => `${An(d)} must support undo and redo of the user's recent actions.`,
    dom: [["text editor"], ["drawing app"], ["spreadsheet"], ["photo editor"], ["form builder"]],
    ok: "Two stacks: one for undo, one for redo", bad: ["One FIFO queue", "A hash set of actions", "A trie of action names", "A min-heap of action names"] },
  { tag: "queue", req: ([d]) => `${d} must be handled strictly in the order they arrive.`,
    dom: [["Print jobs sent to an office printer"], ["Help-desk tickets"], ["Orders at a food counter"], ["Emails waiting to be sent"], ["Cars at a toll booth"]],
    ok: "Queue (first in, first out)", bad: ["Stack (last in, first out)", "Hash set", "Max-heap by size", "Trie"] },
  { tag: "priority-queue", req: ([d]) => `${d} must always be served most urgent first, while new ones keep arriving.`,
    dom: [["Patients in an emergency room"], ["Support tickets"], ["Alerts in a monitoring system"], ["Repair requests in a building"], ["Delivery orders"]],
    ok: "Priority queue (heap)", bad: ["Plain FIFO queue", "Stack", "Hash set", "Trie"] },
  { tag: "trie", req: ([d]) => `${An(d)} must quickly list all stored words that start with what the user has typed so far.`,
    dom: [["search box"], ["contacts app"], ["city picker"], ["code editor's autocomplete"], ["product search bar"]],
    ok: "Trie (prefix tree)", bad: ["Stack", "FIFO queue", "Min-heap", "Circular queue"] },
  { tag: "hash-set", req: ([d]) => `${d} must check whether a value was seen before, in O(1) average time.`,
    dom: [["A sign-up form checking usernames"], ["A web crawler tracking visited URLs"], ["A coupon system tracking used codes"], ["A ticket scanner at a stadium gate"], ["A chat app tracking message IDs"]],
    ok: "Hash set", bad: ["Unsorted list scanned each time", "Stack", "FIFO queue", "Min-heap"] },
  { tag: "back-forward", req: ([d, x]) => `${An(d)} must support Back and Forward through previously visited ${x}.`,
    dom: [["web browser", "pages"], ["file explorer", "folders"], ["music app", "screens"], ["documentation viewer", "topics"], ["photo gallery", "albums"]],
    ok: "Two stacks: one for Back, one for Forward", bad: ["One FIFO queue", "A hash set of visited items", "A min-heap", "A trie"] },
  { tag: "rate-limiter", req: ([d]) => `An API gateway must allow at most N ${d} per user in any rolling minute, checked on every request.`,
    dom: [["login attempts"], ["OTP requests"], ["search calls"], ["file uploads"], ["password resets"]],
    ok: "Hash map from user to a queue of that user's recent request times", bad: ["One global stack of request times", "A sorted array of usernames", "A single counter that is never reset", "A trie of request URLs"] },
  { tag: "graph-bfs", req: ([d, x]) => `${d} must find the fewest hops between two ${x}.`,
    dom: [["A social network", "users"], ["A metro map app", "stations"], ["A flight search", "airports"], ["A network monitor", "routers"], ["A game map", "rooms"]],
    ok: "Graph (adjacency list) searched with BFS", bad: ["A stack of names", "A hash set of names", "A sorted array of names", "A min-heap of names"] },
  { tag: "round-robin", req: ([d, x]) => `${An(d)} must hand work to ${x} in turn, cycling back to the first after the last.`,
    dom: [["load balancer", "servers"], ["task scheduler", "workers"], ["card game", "players"], ["call-centre router", "agents"], ["chore app", "flatmates"]],
    ok: "Circular queue (ring)", bad: ["Stack", "Max-heap", "Trie", "Hash set"] },
  { tag: "min-heap", req: ([d, x]) => `${An(d)} must always hand out the lowest-numbered free ${x}, and ${x}s are freed and taken all the time.`,
    dom: [["parking lot", "spot"], ["hotel", "room"], ["gym", "locker"], ["ID allocator", "ID"], ["server", "port"]],
    ok: "Min-heap of free numbers", bad: ["Stack of free numbers", "FIFO queue of free numbers", "Hash map from number to name", "Trie"] },
  { tag: "hash-map", req: ([d, x, k]) => `${An(d)} must find ${an(x)} by its ${k} in O(1) average time.`,
    dom: [["library", "book", "ISBN"], ["vending machine", "product", "slot code (like A1)"], ["hotel", "booking", "booking ID"], ["parking lot", "ticket", "ticket number"], ["bank", "account", "account number"]],
    ok: "Hash map from key to object", bad: ["Stack", "FIFO queue", "Unsorted list scanned each time", "Min-heap"] },
  { tag: "scheduler", req: ([d, x]) => `${An(d)} must run each ${x} at its scheduled time, always picking the earliest one next.`,
    dom: [["job scheduler", "job"], ["reminder app", "reminder"], ["game engine", "timer event"], ["email service", "scheduled email"], ["billing system", "renewal"]],
    ok: "Min-heap keyed by run time", bad: ["Stack", "FIFO queue", "Hash set", "Max-heap keyed by run time"] },
  { tag: "counting", req: ([d, x]) => `${An(d)} must count how many times each ${x} appears.`,
    dom: [["log analyser", "error code"], ["survey tool", "answer"], ["shop dashboard", "product sold"], ["word-cloud app", "word"], ["voting app", "candidate"]],
    ok: "Hash map from item to count", bad: ["Stack", "FIFO queue", "Min-heap", "Circular queue"] },
];
const DS_Q = [
  (q: string) => `${q} Which data structure fits best?`,
  (q: string) => `Design task: ${q} What should you use?`,
  (q: string) => `${q} Which choice is the best fit?`,
];
const DS_WHY: Record<string, string> = {
  "lru-cache": "The hash map finds an entry in O(1); the doubly linked list keeps entries in recency order, so moving one to the front and evicting the tail are both O(1).",
  "undo-redo": "Undo pops the most recent action (last in, first out) and pushes it onto the redo stack, so two stacks match the behaviour exactly.",
  queue: "First come, first served is exactly first in, first out: a queue.",
  "priority-queue": "A heap gives the most urgent item in O(log n) per insert and removal, whatever order items arrive in.",
  trie: "A trie stores words by shared prefixes, so all words under the typed prefix sit in one subtree.",
  "hash-set": "A hash set answers \"seen before?\" in O(1) average time.",
  "back-forward": "Back pops the latest page (LIFO) and pushes it onto the Forward stack, and Forward does the reverse.",
  "rate-limiter": "Each user's queue holds their recent request times; old times are popped from the front and the queue length is compared with N.",
  "graph-bfs": "The items and links form a graph, and breadth-first search finds the path with the fewest hops.",
  "round-robin": "A circular queue hands out items in turn and wraps around to the first after the last.",
  "min-heap": "A min-heap always gives the smallest free number in O(log n), and freed numbers are pushed back in.",
  "hash-map": "A hash map looks up an object by its key in O(1) average time.",
  scheduler: "A min-heap keyed by run time always gives the earliest job next.",
  counting: "A hash map from item to count updates and reads each count in O(1) average time.",
};

const designDs: DsaFamily = {
  id: "design-data-structure",
  make(r) {
    const ri = idx(r, DS_ROWS.length), di = idx(r, 5), qi = idx(r, DS_Q.length);
    const row = DS_ROWS[ri];
    return {
      stem: DS_Q[qi](row.req(row.dom[di])),
      correct: row.ok,
      distractors: r.shuffle(row.bad),
      explanation: DS_WHY[row.tag],
      tags: ["lld", "data-structures", row.tag],
      signature: `design-data-structure|${ri}|${di}|${qi}`,
    };
  },
};

// ---------------------------------------------------------------- Responsibility (information expert)

const SYSTEMS: { name: string; classes: [string, string][]; jobs: [string, string][] }[] = [
  { name: "library", classes: [["Member", "name, phone, active_loans"], ["Book", "isbn, title, author"], ["Loan", "book, member, due_date, returned_on"], ["Catalog", "books"]],
    jobs: [["work out the late fee for one returned book", "Loan"], ["search books by author", "Catalog"], ["say how many books a member has out right now", "Member"]] },
  { name: "parking lot", classes: [["ParkingLot", "levels"], ["Level", "number, spots"], ["ParkingSpot", "id, size, vehicle"], ["Ticket", "spot, entry_time, exit_time, hourly_rate"]],
    jobs: [["compute the parking fee", "Ticket"], ["find a free spot on one level", "Level"], ["check whether a spot is empty", "ParkingSpot"], ["find which levels still have free spots", "ParkingLot"]] },
  { name: "vending machine", classes: [["VendingMachine", "slots, inserted_amount"], ["Slot", "code, product, count"], ["Product", "name, price"], ["Display", "message"]],
    jobs: [["check whether a slot is sold out", "Slot"], ["add a coin to the amount inserted so far", "VendingMachine"]] },
  { name: "elevator", classes: [["ElevatorController", "elevators"], ["Elevator", "id, current_floor, direction, stops"], ["HallCall", "floor, direction"], ["Door", "is_open"]],
    jobs: [["pick which elevator should answer a new hall call", "ElevatorController"], ["add a floor to one elevator's list of stops", "Elevator"]] },
  { name: "ATM", classes: [["ATM", "cash_in_machine"], ["Card", "number, expiry_date"], ["Account", "balance, daily_limit"], ["Transaction", "amount, kind, time"]],
    jobs: [["check that the balance covers a withdrawal", "Account"], ["check whether the card has expired", "Card"], ["check the machine holds enough cash to pay out", "ATM"]] },
  { name: "ride-booking", classes: [["Rider", "name, rating"], ["Driver", "location, is_available"], ["Trip", "pickup, drop, distance_km, rate_per_km"], ["Dispatcher", "drivers"]],
    jobs: [["compute the trip fare", "Trip"], ["find the nearest available driver", "Dispatcher"], ["mark a driver as busy", "Driver"]] },
  { name: "hotel booking", classes: [["Hotel", "rooms"], ["Room", "number, type, nightly_rate"], ["Booking", "room, guest, check_in, check_out"], ["Guest", "name, phone"]],
    jobs: [["compute the total price of a stay", "Booking"], ["list all rooms of a given type", "Hotel"], ["update the guest's phone number", "Guest"]] },
  { name: "online shop", classes: [["Cart", "items"], ["CartItem", "product, quantity"], ["Product", "name, price, stock"], ["Customer", "name, address"]],
    jobs: [["compute price times quantity for one line", "CartItem"], ["compute the total of the whole cart", "Cart"], ["check whether a product is in stock", "Product"]] },
  { name: "cinema booking", classes: [["Show", "movie, start_time, seats"], ["Seat", "row, number, is_booked"], ["Movie", "title, duration_min"], ["Ticket", "show, seat, price"]],
    jobs: [["check whether a seat is already booked", "Seat"], ["list the free seats for a show", "Show"], ["compute when a show ends", "Show"]] },
  { name: "clinic booking", classes: [["Clinic", "doctors"], ["Doctor", "name, specialty, schedule"], ["Patient", "name, age, history"], ["Appointment", "doctor, patient, time"]],
    jobs: [["find doctors with a given specialty", "Clinic"], ["check whether a doctor is free at a given time", "Doctor"], ["add a visit note to a patient's history", "Patient"]] },
  { name: "banking", classes: [["Bank", "accounts"], ["Account", "balance, interest_rate, owner"], ["Customer", "name, pan"], ["Transfer", "from_account, to_account, amount"]],
    jobs: [["compute this month's interest on an account", "Account"], ["find all accounts owned by a customer", "Bank"], ["check that a transfer amount is positive", "Transfer"]] },
];
const RESP_JOBS = SYSTEMS.flatMap((s, si) => s.jobs.map((_, ji) => [si, ji] as const));
const RESP_Q = [
  (sys: string, list: string, job: string) => `${cap(an(sys))} design has these classes:\n${list}\n\nWhich class should ${job}?`,
  (sys: string, list: string, job: string) => `Give each job to the class that has the data it needs. In this ${sys} design, which class should ${job}?\n${list}`,
  (sys: string, list: string, job: string) => `In ${an(sys)} system:\n${list}\n\nWhich class is the natural owner of the method to ${job}?`,
  (sys: string, list: string, job: string) => `${list}\n\nThese are the classes of ${an(sys)} system. Where should the code to ${job} live?`,
  (sys: string, list: string, job: string) => `You are designing ${an(sys)} system with these classes and fields:\n${list}\n\nWhich class should ${job}?`,
];

const responsibility: DsaFamily = {
  id: "responsibility-owner",
  make(r) {
    const ji = idx(r, RESP_JOBS.length), qi = idx(r, RESP_Q.length);
    const [si, j] = RESP_JOBS[ji];
    const s = SYSTEMS[si];
    const [job, owner] = s.jobs[j];
    const list = s.classes.map(([c, f]) => `- ${c}: ${f}`).join("\n");
    const fields = s.classes.find(([c]) => c === owner)![1];
    return {
      stem: RESP_Q[qi](s.name, list, job),
      correct: owner,
      distractors: r.shuffle(s.classes.map(([c]) => c).filter((c) => c !== owner)),
      explanation: `${owner} holds the data the job needs (${fields}), so it should ${job}. Anywhere else would have to pull that data out of ${owner}.`,
      tags: ["lld", "class-design", "information-expert"],
      signature: `responsibility-owner|${ji}|${qi}`,
    };
  },
};

// ---------------------------------------------------------------- Extensibility (least change)

const EXT_ROWS: [string, string, string, [string, string, string], string, string, string, string][] = [
  ["parking lot", "bikes, cars and trucks", "vehicle type", ["buses", "vans", "electric cars"], "Vehicle", "required_spot_size", "ParkingLot", "vehicle_type"],
  ["checkout", "card, UPI and net-banking payments", "payment method", ["wallet payments", "pay-later payments", "gift cards"], "PaymentMethod", "pay", "Checkout", "method_name"],
  ["notification service", "email, SMS and push messages", "channel", ["WhatsApp messages", "Slack messages", "voice calls"], "Channel", "send", "Notifier", "channel"],
  ["geometry app", "circles, squares and triangles", "shape", ["hexagons", "ellipses", "trapeziums"], "Shape", "area", "AreaReport", "shape_kind"],
  ["reporting tool", "CSV, JSON and PDF exports", "format", ["Excel exports", "XML exports", "Markdown exports"], "Exporter", "export", "ReportService", "fmt"],
  ["online store", "courier, post and same-day delivery", "shipping method", ["drone delivery", "locker pickup", "international shipping"], "ShippingMethod", "cost", "OrderService", "carrier"],
  ["shopping cart", "percentage, flat and buy-2-get-1 discounts", "discount rule", ["first-order discounts", "loyalty discounts", "bundle discounts"], "DiscountRule", "apply", "Cart", "rule"],
  ["ride app", "auto, mini and sedan rides", "ride type", ["bike taxis", "SUV rides", "shared rides"], "RideType", "fare", "FareService", "ride_type"],
  ["vending machine", "coins, notes and cards", "payment type", ["UPI QR payments", "tokens", "wallet taps"], "PaymentAcceptor", "accept", "VendingMachine", "payment_type"],
  ["monitoring dashboard", "temperature, humidity and pressure sensors", "sensor type", ["CO2 sensors", "light sensors", "motion sensors"], "Sensor", "read", "Dashboard", "sensor_type"],
  ["file upload service", "local disk, FTP and network-drive storage", "storage type", ["cloud storage", "database blob storage", "tape archive storage"], "Storage", "save", "UploadService", "storage_type"],
  ["bank", "savings, current and fixed-deposit accounts", "account type", ["recurring-deposit accounts", "salary accounts", "student accounts"], "Account", "monthly_interest", "InterestJob", "account_type"],
];
const EXT_Q = [
  (s: string, k: string, n: string) => `${cap(an(s))} supports ${k}. Support for ${n} is coming next, and more will follow. Which design needs the least change to existing code?`,
  (s: string, k: string, n: string) => `${cap(an(s))} handles ${k}; ${n} must be added soon. Which design follows the Open/Closed Principle best?`,
  (s: string, k: string, n: string) => `The code for ${an(s)} supports ${k}. Which design lets you add ${n} without editing existing classes?`,
  (s: string, k: string, n: string) => `${cap(an(s))} must handle ${k} now and ${n} later. Which design is easiest to extend?`,
  (s: string, k: string, n: string) => `Your team is building ${an(s)} for ${k}. The product owner says ${n} are next. Which design should you choose?`,
];

const extensibility: DsaFamily = {
  id: "extensibility",
  make(r) {
    const ri = idx(r, EXT_ROWS.length), ni = idx(r, 3), qi = idx(r, EXT_Q.length);
    const [sys, kinds, noun, news, base, m, host, param] = EXT_ROWS[ri];
    return {
      stem: EXT_Q[qi](sys, kinds, news[ni]),
      correct: `An abstract ${base} with ${m}(), overridden by one subclass per ${noun}; ${host} just calls ${m}()`,
      distractors: r.shuffle([
        `One ${host}.${m}() with an if/elif chain on ${an(param)} string`,
        `A separate copy of ${host} for each ${noun}`,
        `A boolean field on ${host} for every ${noun}, checked in each method`,
        `Plain dictionaries for each ${noun}, with every caller handling the differences`,
      ]),
      explanation: `With polymorphism, adding ${news[ni]} means adding one new ${base} subclass while ${host} keeps calling ${m}() unchanged. The other designs force edits or copies in several places.`,
      tags: ["lld", "class-design", "polymorphism"],
      signature: `extensibility|${ri}|${ni}|${qi}`,
    };
  },
};

// ---------------------------------------------------------------- State machine trace (computed)

const MACHINES: { name: string; start: string; states: string[]; t: [string, string, string][] }[] = [
  { name: "vending machine", start: "Idle", states: ["Idle", "HasCoin", "Dispensing", "SoldOut"],
    t: [["Idle", "coin", "HasCoin"], ["HasCoin", "refund", "Idle"], ["HasCoin", "select", "Dispensing"], ["Dispensing", "done", "Idle"], ["Dispensing", "last_item", "SoldOut"], ["SoldOut", "restock", "Idle"]] },
  { name: "order", start: "Placed", states: ["Placed", "Paid", "Shipped", "Delivered", "Cancelled"],
    t: [["Placed", "pay", "Paid"], ["Placed", "cancel", "Cancelled"], ["Paid", "ship", "Shipped"], ["Paid", "cancel", "Cancelled"], ["Shipped", "deliver", "Delivered"]] },
  { name: "elevator", start: "Idle", states: ["Idle", "MovingUp", "MovingDown", "DoorsOpen"],
    t: [["Idle", "call_up", "MovingUp"], ["Idle", "call_down", "MovingDown"], ["MovingUp", "arrive", "DoorsOpen"], ["MovingDown", "arrive", "DoorsOpen"], ["DoorsOpen", "close", "Idle"]] },
  { name: "ATM session", start: "Idle", states: ["Idle", "CardInserted", "Authenticated", "Dispensing"],
    t: [["Idle", "insert_card", "CardInserted"], ["CardInserted", "pin_ok", "Authenticated"], ["CardInserted", "eject", "Idle"], ["Authenticated", "withdraw", "Dispensing"], ["Authenticated", "eject", "Idle"], ["Dispensing", "done", "Authenticated"]] },
  { name: "document", start: "Draft", states: ["Draft", "InReview", "Approved", "Published"],
    t: [["Draft", "submit", "InReview"], ["InReview", "reject", "Draft"], ["InReview", "approve", "Approved"], ["Approved", "publish", "Published"], ["Published", "unpublish", "Draft"]] },
  { name: "ride", start: "Requested", states: ["Requested", "Accepted", "OnTrip", "Completed", "Cancelled"],
    t: [["Requested", "accept", "Accepted"], ["Requested", "cancel", "Cancelled"], ["Accepted", "start", "OnTrip"], ["Accepted", "cancel", "Cancelled"], ["OnTrip", "end", "Completed"]] },
  { name: "audio player", start: "Stopped", states: ["Stopped", "Playing", "Paused", "Buffering"],
    t: [["Stopped", "play", "Playing"], ["Playing", "pause", "Paused"], ["Paused", "play", "Playing"], ["Playing", "stop", "Stopped"], ["Paused", "stop", "Stopped"], ["Playing", "slow_network", "Buffering"], ["Buffering", "network_ok", "Playing"]] },
];
const STATE_Q = [
  (n: string, s: string, ev: string) => `${cap(an(n))} follows this transition table. An event not in the table for the current state is ignored. It starts in ${s}. Which state is it in after the events ${ev}?`,
  (n: string, s: string, ev: string) => `This table drives ${an(n)}; events with no entry for the current state change nothing. Starting from ${s}, these events happen in order: ${ev}. What is the final state?`,
];

const stateTrace: DsaFamily = {
  id: "state-trace",
  make(r) {
    const mi = idx(r, MACHINES.length), qi = idx(r, STATE_Q.length);
    const mc = MACHINES[mi];
    const events = [...new Set(mc.t.map((x) => x[1]))];
    // Mostly valid events so the trace moves; some ignored ones test the rule.
    const seq: string[] = [];
    let s = mc.start;
    const path = [s];
    for (let i = r.int(4, 6); i > 0; i--) {
      const valid = mc.t.filter(([from]) => from === s);
      const e = valid.length && r.bool(0.7) ? r.pick(valid)[1] : r.pick(events);
      seq.push(e);
      s = mc.t.find(([from, ev]) => from === s && ev === e)?.[2] ?? s;
      path.push(s);
    }
    const table = py("T = {", ...mc.t.map(([a, e, b]) => `    ("${a}", "${e}"): "${b}",`), "}");
    return {
      stem: `${STATE_Q[qi](mc.name, mc.start, seq.join(", "))}\n${table}`,
      correct: s,
      distractors: r.shuffle(mc.states.filter((x) => x !== s)),
      explanation: `Following the table step by step gives ${path.join(" → ")}; ignored events leave the state unchanged.`,
      tags: ["lld", "state-machine", snake(mc.name.replace(/ (\w)/g, (_, c: string) => c.toUpperCase()))],
      signature: `state-trace|${mi}|${qi}|${seq.join(",")}`,
    };
  },
};

// ---------------------------------------------------------------- LRU cache trace (computed)

type Op = ["put" | "get", string];
/** Runs ops on a cache of size cap. policy: "lru" (get refreshes), "fifo" (insertion order), "mru" (evict most recent). */
function runCache(ops: Op[], cap: number, policy: "lru" | "fifo" | "mru") {
  const order: string[] = []; // least recent / oldest first
  const evicted: string[] = [];
  for (const [kind, k] of ops) {
    const has = order.includes(k);
    if (kind === "get") {
      if (has && policy !== "fifo") order.push(...order.splice(order.indexOf(k), 1));
      continue;
    }
    if (has) {
      if (policy !== "fifo") order.push(...order.splice(order.indexOf(k), 1));
      continue;
    }
    if (order.length === cap) evicted.push(policy === "mru" ? order.pop()! : order.shift()!);
    order.push(k);
  }
  return { keys: [...order].sort().join(", "), evicted };
}

const LRU_THINGS = ["user sessions", "product pages", "image thumbnails", "DNS answers", "API responses", "user profiles"];
const lruTrace: DsaFamily = {
  id: "lru-trace",
  make(r) {
    const cap = r.int(2, 3), ti = idx(r, LRU_THINGS.length);
    const keys = ["A", "B", "C", "D", "E"].slice(0, cap + 2);
    const ops: Op[] = Array.from({ length: r.int(6, 8) }, () => [r.bool(0.35) ? "get" : "put", r.pick(keys)]);
    const lru = runCache(ops, cap, "lru"), fifo = runCache(ops, cap, "fifo"), mru = runCache(ops, cap, "mru");
    if (lru.keys === fifo.keys || lru.evicted.length === 0) throw new Error("trace does not test LRU");
    const size = lru.keys.split(", ").length;
    const wrong = new Set([fifo.keys, mru.keys].filter((k) => k !== lru.keys));
    for (let g = 0; wrong.size < 3 && g < 50; g++) {
      const k = r.sample(keys, size).sort().join(", ");
      if (k !== lru.keys) wrong.add(k);
    }
    if (wrong.size < 3) throw new Error("not enough distractors");
    let v = 0;
    const lines = ops.map(([kind, k]) => (kind === "put" ? `cache.put("${k}", ${++v})` : `cache.get("${k}")`));
    return {
      stem: `An LRU cache of ${LRU_THINGS[ti]} holds at most ${cap} entries. get() and put() both mark a key as most recently used; a get() miss changes nothing. Which keys are in the cache after these calls?\n` +
        py(`cache = LRUCache(capacity=${cap})`, ...lines),
      correct: lru.keys,
      distractors: [...wrong],
      explanation: `Each time the cache is full, the least recently used key is evicted: ${lru.evicted.join(", then ")}. That leaves ${lru.keys}.`,
      tags: ["lld", "cache", "lru"],
      signature: `lru-trace|${cap}|${ti}|${ops.map((o) => o.join(":")).join(",")}`,
    };
  },
};

// ---------------------------------------------------------------- Rate limiter trace (computed)

function allowed(times: number[], n: number, w: number, sliding: boolean) {
  const ok: number[] = [];
  for (const t of times) {
    const inWindow = ok.filter((x) => (sliding ? x > t - w : Math.floor(x / w) === Math.floor(t / w))).length;
    if (inWindow < n) ok.push(t);
  }
  return ok;
}
const RL_THINGS = ["login attempts", "OTP requests", "search calls", "file uploads", "password resets", "API calls"];

const rateLimiterTrace: DsaFamily = {
  id: "rate-limiter-trace",
  make(r) {
    const n = r.int(2, 3), w = r.pick([10, 60]), sliding = r.bool(), ti = idx(r, RL_THINGS.length);
    const times = r.sample(Array.from({ length: 3 * w }, (_, i) => i), r.int(6, 9)).sort((a, b) => a - b);
    const ok = allowed(times, n, w, sliding), other = allowed(times, n, w, !sliding);
    if (ok.length === other.length) throw new Error("both algorithms agree");
    const ans = ok.length;
    const cands = [other.length, times.length, ans + 1, ans - 1, ans + 2, ans - 2].filter((x) => x !== ans && x >= 0 && x <= times.length);
    const distractors = [...new Set(cands)].map(String);
    const thing = RL_THINGS[ti];
    const rule = sliding
      ? `A rate limiter allows one of a user's ${thing} at second t only if fewer than ${n} of their allowed requests happened in seconds t−${w - 1} to t (a sliding window of ${w} s).`
      : `A rate limiter allows at most ${n} ${thing} per user in each fixed window of ${w} seconds (seconds 0–${w - 1}, ${w}–${2 * w - 1}, and so on).`;
    return {
      stem: `${rule} Rejected requests do not count. One user sends requests at seconds ${times.join(", ")}. How many are allowed?`,
      correct: String(ans),
      distractors,
      explanation: `Allowed at seconds ${ok.join(", ")}, so ${ans} of ${times.length} get through.`,
      tags: ["lld", "rate-limiter", sliding ? "sliding-window" : "fixed-window"],
      signature: `rate-limiter-trace|${n}|${w}|${sliding}|${ti}|${times.join(",")}`,
    };
  },
};

export const LLD_FAMILIES: DsaFamily[] = [
  solidViolation,
  solidFix,
  relationshipKind,
  relationshipCode,
  multiplicity,
  patternRequirement,
  patternCode,
  designDs,
  responsibility,
  extensibility,
  stateTrace,
  lruTrace,
  rateLimiterTrace,
];


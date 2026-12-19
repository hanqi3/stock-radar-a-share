import test from "node:test";
import assert from "node:assert/strict";
import { repairStockName, repairStockNames, referenceFromStocks } from "../lib/name-repair.js";
import { buildSearchIndex, suggest } from "../lib/search.js";

test("restores names shortened by ex-rights decorations", () => {
  assert.equal(repairStockName("XD贵州茅", "贵州茅台"), "XD贵州茅台");
  assert.equal(repairStockName("XD重庆啤", "重庆啤酒"), "XD重庆啤酒");
  assert.equal(repairStockName("XD思维列", "思维列控"), "XD思维列控");
  assert.equal(repairStockName("XD国航远", "国航远洋"), "XD国航远洋");
  assert.equal(repairStockName("N泓毅", "泓毅股份"), "N泓毅股份");
});

test("restores names truncated without a decoration", () => {
  assert.equal(repairStockName("华润新能", "华润新能源"), "华润新能源");
  assert.equal(repairStockName("粤芯半导", "粤芯半导体"), "粤芯半导体");
  assert.equal(repairStockName("*ST三六", "*ST三六五"), "*ST三六五");
});

test("keeps the decoration when the bare name is already complete", () => {
  assert.equal(repairStockName("XD中纺标", "中纺标"), "XD中纺标");
  assert.equal(repairStockName("贵州茅台", "贵州茅台"), "贵州茅台");
});

test("cleans up padded and full-width snapshot names", () => {
  assert.equal(repairStockName("万 科Ａ", "万科A"), "万科A");
  assert.equal(repairStockName("五 粮 液", "五粮液"), "五粮液");
  assert.equal(repairStockName("京东方Ａ", "京东方A"), "京东方A");
});

test("leaves names alone when the reference is unrelated", () => {
  assert.equal(repairStockName("旧公司", "新公司名称"), "旧公司");
  assert.equal(repairStockName("贵州茅台", "贵州银行"), "贵州茅台");
});

test("applies references across a snapshot and reports changes", () => {
  const stocks = [
    { code: "600519", name: "XD贵州茅" },
    { code: "000002", name: "万 科Ａ" },
    { code: "123456", name: "未匹配" }
  ];
  const reference = new Map([
    ["600519", "贵州茅台"],
    ["000002", "万科A"]
  ]);
  const result = repairStockNames(stocks, reference);
  assert.deepEqual(
    result.stocks.map((s) => s.name),
    ["XD贵州茅台", "万科A", "未匹配"]
  );
  assert.equal(result.changes.length, 2);
});

test("referenceFromStocks strips decorations and skips duplicates", () => {
  const map = referenceFromStocks([
    { code: "600519", name: "XD贵州茅台" },
    { code: "600519", name: "贵州茅台" },
    { code: "000001", name: "平安银行" }
  ]);
  assert.equal(map.get("600519"), "贵州茅台");
  assert.equal(map.get("000001"), "平安银行");
});

test("restored names keep pinyin search working", () => {
  const stocks = [
    { code: "600519", name: "XD贵州茅台", industry: "白酒", industries: [], concepts: [] },
    { code: "600132", name: "XD重庆啤酒", industry: "啤酒", industries: [], concepts: [] }
  ];
  const lookup = {
    names: {
      "贵州茅台": ["guizhoumaotai", "gzmt"],
      "重庆啤酒": ["chongqingpijiu", "cqpj"]
    },
    chars: {}
  };
  const index = buildSearchIndex(stocks, lookup);
  for (const query of ["600519", "贵州茅台", "guizhoumaotai", "gzmt"]) {
    assert.equal(suggest(index, query)[0]?.code, "600519", query);
  }
});

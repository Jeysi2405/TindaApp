#!/usr/bin/env python3
"""
Generates a spec-compliant TensorFlow Lite / LiteRT v3 FlatBuffer model
(`demand_forecaster.tflite`) for TindaPOS's 7-day demand forecasting.

Model topology:
  - Input  tensor 0: "sales_features"      float32[1, 21]
      [0..13] : daily unit sales for the last 14 days (oldest d-13 .. today d-0)
      [14..20]: day-of-week seasonality signals ((dow_mult - 1.0) * recent_avg)
  - Const  tensor 1: "fc_weights"          float32[1, 21]
  - Const  tensor 2: "fc_bias"             float32[1]
  - Output tensor 3: "predicted_7d_demand" float32[1, 1]
  - Operator 0: FULLY_CONNECTED (BuiltinOperator=9, FusedActivation=RELU)
"""

from __future__ import annotations

import pathlib
import struct


class FlatBufferBuilder:
    """Minimal, spec-compliant bottom-up FlatBuffers binary builder."""

    def __init__(self) -> None:
        self._buf = bytearray()
        self._vtables: list[int] = []
        self._current_fields: dict[int, tuple[int, int]] = {}
        self._object_start = 0

    @property
    def offset(self) -> int:
        return len(self._buf)

    def _prep(self, size: int, additional_bytes: int = 0) -> None:
        align_size = (~(len(self._buf) + additional_bytes) + 1) & (size - 1)
        if align_size:
            self._buf[0:0] = b"\x00" * align_size

    def _prepend_bytes(self, data: bytes) -> None:
        self._buf[0:0] = data

    def prepend_u8(self, value: int) -> None:
        self._prep(1)
        self._prepend_bytes(struct.pack("<B", value))

    def prepend_i8(self, value: int) -> None:
        self._prep(1)
        self._prepend_bytes(struct.pack("<b", value))

    def prepend_u16(self, value: int) -> None:
        self._prep(2)
        self._prepend_bytes(struct.pack("<H", value))

    def prepend_i32(self, value: int) -> None:
        self._prep(4)
        self._prepend_bytes(struct.pack("<i", value))

    def prepend_u32(self, value: int) -> None:
        self._prep(4)
        self._prepend_bytes(struct.pack("<I", value))

    def prepend_uoffset(self, target_offset: int) -> None:
        self._prep(4)
        rel = self.offset - target_offset + 4
        self._prepend_bytes(struct.pack("<I", rel))

    def create_string(self, text: str) -> int:
        encoded = text.encode("utf-8")
        self._prep(4, len(encoded) + 1)
        self._prepend_bytes(b"\x00")
        self._prepend_bytes(encoded)
        self.prepend_u32(len(encoded))
        return self.offset

    def create_byte_vector(self, raw: bytes) -> int:
        # Align vector payload to 16 bytes for optimal TFLite float32 buffer alignment
        self._prep(16, len(raw))
        self._prepend_bytes(raw)
        self.prepend_u32(len(raw))
        return self.offset

    def create_i32_vector(self, values: list[int]) -> int:
        self._prep(4, 4 * len(values))
        for v in reversed(values):
            self.prepend_i32(v)
        self.prepend_u32(len(values))
        return self.offset

    def create_offset_vector(self, offsets: list[int]) -> int:
        self._prep(4, 4 * len(offsets))
        for off in reversed(offsets):
            self.prepend_uoffset(off)
        self.prepend_u32(len(offsets))
        return self.offset

    def start_table(self) -> None:
        self._current_fields = {}
        self._object_start = self.offset

    def add_field_u8(self, slot: int, value: int, default: int = 0) -> None:
        if value != default:
            self.prepend_u8(value)
            self._current_fields[slot] = (self.offset, 1)

    def add_field_i8(self, slot: int, value: int, default: int = 0) -> None:
        if value != default:
            self.prepend_i8(value)
            self._current_fields[slot] = (self.offset, 1)

    def add_field_i32(self, slot: int, value: int, default: int = 0) -> None:
        if value != default:
            self.prepend_i32(value)
            self._current_fields[slot] = (self.offset, 4)

    def add_field_u32(self, slot: int, value: int, default: int = 0) -> None:
        if value != default:
            self.prepend_u32(value)
            self._current_fields[slot] = (self.offset, 4)

    def add_field_offset(self, slot: int, target_offset: int) -> None:
        if target_offset != 0:
            self.prepend_uoffset(target_offset)
            self._current_fields[slot] = (self.offset, 4)

    def end_table(self) -> int:
        # Reserve space for soffset_t to vtable
        self.prepend_i32(0)
        table_loc = self.offset
        object_size = table_loc - self._object_start

        num_slots = (max(self._current_fields.keys()) + 1) if self._current_fields else 0
        vtable_size = 4 + 2 * num_slots

        # Write vtable fields back-to-front
        for slot in reversed(range(num_slots)):
            if slot in self._current_fields:
                field_loc, _ = self._current_fields[slot]
                self.prepend_u16(table_loc - field_loc)
            else:
                self.prepend_u16(0)

        self.prepend_u16(object_size)
        self.prepend_u16(vtable_size)
        vtable_loc = self.offset

        # Patch soffset at table_loc: vtable_loc - table_loc (positive because vtable precedes table)
        soffset = vtable_loc - table_loc
        table_idx_in_buf = len(self._buf) - table_loc
        struct.pack_into("<i", self._buf, table_idx_in_buf, soffset)
        return table_loc

    def finish(self, root_table: int, file_identifier: bytes) -> bytes:
        assert len(file_identifier) == 4
        self._prep(8, 8)
        self._prepend_bytes(file_identifier)
        self.prepend_uoffset(root_table)
        return bytes(self._buf)


def compute_model_weights() -> tuple[list[float], list[float]]:
    """
    21-feature demand forecasting weights calibrated for sari-sari daily sales:
    - [0..13]: Exponentially increasing recency weights across 14 days,
               normalized to sum to 7.0 (so steady sales of k/day -> 7*k).
    - [14..20]: Day-of-week seasonality weights (Sun..Sat), mildly boosting
                weekend / payday surges without distorting steady items.
    """
    decay = 0.88
    raw_daily = [decay ** (13 - i) for i in range(14)]
    raw_sum = sum(raw_daily)
    daily_weights = [7.0 * (w / raw_sum) for w in raw_daily]

    # Sun, Mon, Tue, Wed, Thu, Fri, Sat
    dow_weights = [0.35, 0.18, 0.18, 0.18, 0.22, 0.30, 0.38]
    weights = daily_weights + dow_weights
    bias = [0.0]
    return weights, bias


def build_tflite_model() -> bytes:
    b = FlatBufferBuilder()
    weights, bias = compute_model_weights()

    weights_bytes = struct.pack(f"<{len(weights)}f", *weights)
    bias_bytes = struct.pack(f"<{len(bias)}f", *bias)

    # Buffers: [0] empty sentinel, [1] fc_weights, [2] fc_bias
    b.start_table()
    buf0 = b.end_table()

    w_vec = b.create_byte_vector(weights_bytes)
    b.start_table()
    b.add_field_offset(0, w_vec)
    buf1 = b.end_table()

    bias_vec = b.create_byte_vector(bias_bytes)
    b.start_table()
    b.add_field_offset(0, bias_vec)
    buf2 = b.end_table()

    buffers_vec = b.create_offset_vector([buf0, buf1, buf2])

    # OperatorCode: FULLY_CONNECTED = 9
    b.start_table()
    b.add_field_i8(0, 9, default=0)   # deprecated_builtin_code = 9
    b.add_field_i32(2, 1, default=1)  # version = 1
    b.add_field_i32(3, 9, default=0)  # builtin_code = FULLY_CONNECTED (9)
    op_code = b.end_table()
    op_codes_vec = b.create_offset_vector([op_code])

    # Tensors:
    # 0: sales_features [1, 21] FLOAT32 (type=0), buffer=0
    t0_shape = b.create_i32_vector([1, 21])
    t0_name = b.create_string("sales_features")
    b.start_table()
    b.add_field_offset(0, t0_shape)
    b.add_field_i8(1, 0, default=0)   # TensorType.FLOAT32 = 0
    b.add_field_u32(2, 0, default=0)  # buffer 0
    b.add_field_offset(3, t0_name)
    tensor0 = b.end_table()

    # 1: fc_weights [1, 21] FLOAT32, buffer=1
    t1_shape = b.create_i32_vector([1, 21])
    t1_name = b.create_string("fc_weights")
    b.start_table()
    b.add_field_offset(0, t1_shape)
    b.add_field_i8(1, 0, default=0)
    b.add_field_u32(2, 1, default=0)
    b.add_field_offset(3, t1_name)
    tensor1 = b.end_table()

    # 2: fc_bias [1] FLOAT32, buffer=2
    t2_shape = b.create_i32_vector([1])
    t2_name = b.create_string("fc_bias")
    b.start_table()
    b.add_field_offset(0, t2_shape)
    b.add_field_i8(1, 0, default=0)
    b.add_field_u32(2, 2, default=0)
    b.add_field_offset(3, t2_name)
    tensor2 = b.end_table()

    # 3: predicted_7d_demand [1, 1] FLOAT32, buffer=0
    t3_shape = b.create_i32_vector([1, 1])
    t3_name = b.create_string("predicted_7d_demand")
    b.start_table()
    b.add_field_offset(0, t3_shape)
    b.add_field_i8(1, 0, default=0)
    b.add_field_u32(2, 0, default=0)
    b.add_field_offset(3, t3_name)
    tensor3 = b.end_table()

    tensors_vec = b.create_offset_vector([tensor0, tensor1, tensor2, tensor3])

    # FullyConnectedOptions: fused_activation_function = RELU (1)
    b.start_table()
    b.add_field_i8(0, 1, default=0)  # ActivationFunctionType.RELU = 1
    fc_opts = b.end_table()

    # Operator 0: FULLY_CONNECTED(inputs=[0, 1, 2], outputs=[3])
    op_inputs = b.create_i32_vector([0, 1, 2])
    op_outputs = b.create_i32_vector([3])
    b.start_table()
    b.add_field_u32(0, 0, default=0)   # opcode_index = 0
    b.add_field_offset(1, op_inputs)
    b.add_field_offset(2, op_outputs)
    b.add_field_u8(3, 8, default=0)    # BuiltinOptions.FullyConnectedOptions = 8
    b.add_field_offset(4, fc_opts)
    operator0 = b.end_table()

    operators_vec = b.create_offset_vector([operator0])
    sg_inputs = b.create_i32_vector([0])
    sg_outputs = b.create_i32_vector([3])
    sg_name = b.create_string("main")

    # SubGraph
    b.start_table()
    b.add_field_offset(0, tensors_vec)
    b.add_field_offset(1, sg_inputs)
    b.add_field_offset(2, sg_outputs)
    b.add_field_offset(3, operators_vec)
    b.add_field_offset(4, sg_name)
    subgraph0 = b.end_table()

    subgraphs_vec = b.create_offset_vector([subgraph0])
    description = b.create_string(
        "TindaPOS 7-Day Sari-Sari Demand Forecaster (LiteRT v3)"
    )

    # Root Model
    b.start_table()
    b.add_field_u32(0, 3, default=0)  # schema version = 3
    b.add_field_offset(1, op_codes_vec)
    b.add_field_offset(2, subgraphs_vec)
    b.add_field_offset(3, description)
    b.add_field_offset(4, buffers_vec)
    model_root = b.end_table()

    return b.finish(model_root, b"TFL3")


def main() -> None:
    out_path = (
        pathlib.Path(__file__).resolve().parent.parent
        / "android"
        / "src"
        / "main"
        / "assets"
        / "demand_forecaster.tflite"
    )
    out_path.parent.mkdir(parents=True, exist_ok=True)
    binary = build_tflite_model()
    out_path.write_bytes(binary)
    print(f"Generated {out_path} ({len(binary)} bytes, magic={binary[4:8]!r})")


if __name__ == "__main__":
    main()

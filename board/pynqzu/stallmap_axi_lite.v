`timescale 1ns/1ps

module stallmap_axi_lite #(
    parameter integer C_S_AXI_ADDR_WIDTH = 7
)(
    input  wire        s_axi_aclk,
    input  wire        s_axi_aresetn,
    input  wire [C_S_AXI_ADDR_WIDTH-1:0] s_axi_awaddr,
    input  wire        s_axi_awvalid,
    output wire        s_axi_awready,
    input  wire [31:0] s_axi_wdata,
    input  wire [3:0]  s_axi_wstrb,
    input  wire        s_axi_wvalid,
    output wire        s_axi_wready,
    output wire [1:0]  s_axi_bresp,
    output wire        s_axi_bvalid,
    input  wire        s_axi_bready,
    input  wire [C_S_AXI_ADDR_WIDTH-1:0] s_axi_araddr,
    input  wire        s_axi_arvalid,
    output wire        s_axi_arready,
    output wire [31:0] s_axi_rdata,
    output wire [1:0]  s_axi_rresp,
    output wire        s_axi_rvalid,
    input  wire        s_axi_rready
);
    reg aw_en;
    reg [C_S_AXI_ADDR_WIDTH-1:0] awaddr;
    reg [C_S_AXI_ADDR_WIDTH-1:0] araddr;
    reg [31:0] axi_rdata;
    reg axi_awready;
    reg axi_wready;
    reg axi_bvalid;
    reg axi_arready;
    reg axi_rvalid;

    assign s_axi_awready = axi_awready;
    assign s_axi_wready = axi_wready;
    assign s_axi_bresp = 2'b00;
    assign s_axi_bvalid = axi_bvalid;
    assign s_axi_arready = axi_arready;
    assign s_axi_rdata = axi_rdata;
    assign s_axi_rresp = 2'b00;
    assign s_axi_rvalid = axi_rvalid;

    // Register map (byte offsets):
    //   0x00 ctrl_reg     [0]=soft_rst (default 1), [1]=bist_bp_en, [2]=bist_start (pulse)
    //   0x04 din_reg      legacy single-beat input payload
    //   0x08 iv_reg       legacy single-beat input valid
    //   0x0C ory_reg      legacy single-beat output ready
    //   0x10 stall_dout   (RO) live DUT output payload
    //   0x14 status       (RO) {30'b0, stall_ov, stall_ir}
    //   0x18 bist_len     number of beats for cycle-accurate hardware BIST (default 512)
    //   0x1C in_count     (RO) exact accepted input handshakes (iv && ir)
    //   0x20 out_count    (RO) exact accepted output handshakes (ov && ory)
    //   0x24 err_count    (RO) payload/sequence mismatches observed during BIST
    //   0x28 bist_status  (RO) {29'b0, bist_pass, bist_done, bist_busy}
    //   0x2C latched_dout (RO) last output payload captured on ov && ory
    //   0x30 cycle_count  (RO) total clock cycles during BIST until final output beat

    reg [31:0] ctrl_reg;
    reg [31:0] din_reg;
    reg iv_reg, ory_reg;
    reg [3:0] en_reg;
    reg [31:0] bist_len;

    reg        bist_busy;
    reg        bist_done;
    reg        bist_pass;
    reg        bist_bp_en;
    reg [15:0] lfsr;
    reg [31:0] sent_count;
    reg [31:0] in_count;
    reg [31:0] out_count;
    reg [31:0] err_count;
    reg [31:0] cycle_count;
    reg [31:0] latched_dout;

    wire rst = !s_axi_aresetn || ctrl_reg[0];
    wire axi_wr_fire = axi_awready && s_axi_awvalid && axi_wready && s_axi_wvalid;

    wire bist_iv  = bist_busy && (sent_count < bist_len);
    wire bist_ory = bist_bp_en ? (lfsr[0] | lfsr[1]) : 1'b1;

    wire [31:0] mux_din = bist_busy ? (32'hA500_0000 ^ sent_count) : din_reg;
    wire        mux_iv  = bist_busy ? bist_iv : iv_reg;
    wire        mux_ory = bist_busy ? bist_ory : ory_reg;

    wire stall_ir, stall_ov;
    wire [31:0] stall_dout;

    wire in_fire  = mux_iv && stall_ir;
    wire out_fire = stall_ov && mux_ory;

    stallmap stallmap_inst(
        .clk(s_axi_aclk),
        .rst(rst),
        .en(en_reg),
        .din(mux_din),
        .iv(mux_iv),
        .ir(stall_ir),
        .dout(stall_dout),
        .ov(stall_ov),
        .ory(mux_ory)
    );

    always @(posedge s_axi_aclk) begin
        if (!s_axi_aresetn) begin
            axi_awready <= 1'b0;
            axi_wready <= 1'b0;
            aw_en <= 1'b1;
            awaddr <= 0;
        end else begin
            if (!axi_awready && s_axi_awvalid && s_axi_wvalid && aw_en) begin
                axi_awready <= 1'b1;
                axi_wready <= 1'b1;
                aw_en <= 1'b0;
                awaddr <= s_axi_awaddr;
            end else if (s_axi_bvalid && s_axi_bready) begin
                aw_en <= 1'b1;
            end else begin
                axi_awready <= 1'b0;
                axi_wready <= 1'b0;
            end
        end
    end

    always @(posedge s_axi_aclk) begin
        if (!s_axi_aresetn) begin
            axi_bvalid <= 1'b0;
            din_reg <= 32'd0;
            iv_reg <= 1'b0;
            ory_reg <= 1'b0;
            en_reg <= 4'b1111;
            ctrl_reg <= 32'h1;
            bist_len <= 32'd512;
            bist_busy <= 1'b0;
            bist_done <= 1'b0;
            bist_pass <= 1'b0;
            bist_bp_en <= 1'b0;
            lfsr <= 16'hACE1;
            sent_count <= 32'd0;
            in_count <= 32'd0;
            out_count <= 32'd0;
            err_count <= 32'd0;
            cycle_count <= 32'd0;
            latched_dout <= 32'd0;
        end else begin
            if (axi_bvalid && s_axi_bready) begin
                axi_bvalid <= 1'b0;
            end else if (axi_wr_fire) begin
                case (awaddr[6:2])
                    5'h00: begin
                        if (s_axi_wstrb[0]) begin
                            // Keep bit 0 (soft_rst) and bit 1 (bist_bp_en); bit 2 is start pulse
                            ctrl_reg <= {30'b0, s_axi_wdata[1:0]};
                            if (s_axi_wdata[0]) begin
                                bist_busy <= 1'b0;
                                bist_done <= 1'b0;
                                bist_pass <= 1'b0;
                                sent_count <= 32'd0;
                                in_count <= 32'd0;
                                out_count <= 32'd0;
                                err_count <= 32'd0;
                                cycle_count <= 32'd0;
                                lfsr <= 16'hACE1;
                            end else if (s_axi_wdata[2] && bist_len != 32'd0) begin
                                bist_busy <= 1'b1;
                                bist_done <= 1'b0;
                                bist_pass <= 1'b0;
                                bist_bp_en <= s_axi_wdata[1];
                                sent_count <= 32'd0;
                                in_count <= 32'd0;
                                out_count <= 32'd0;
                                err_count <= 32'd0;
                                cycle_count <= 32'd0;
                                lfsr <= 16'hACE1;
                            end
                        end
                    end
                    5'h01: begin
                        if (s_axi_wstrb[0]) din_reg[7:0]   <= s_axi_wdata[7:0];
                        if (s_axi_wstrb[1]) din_reg[15:8]  <= s_axi_wdata[15:8];
                        if (s_axi_wstrb[2]) din_reg[23:16] <= s_axi_wdata[23:16];
                        if (s_axi_wstrb[3]) din_reg[31:24] <= s_axi_wdata[31:24];
                    end
                    5'h02: begin
                        if (s_axi_wstrb[0]) iv_reg <= s_axi_wdata[0];
                    end
                    5'h03: begin
                        if (s_axi_wstrb[0]) ory_reg <= s_axi_wdata[0];
                    end
                    5'h06: begin
                        if (s_axi_wstrb[0]) bist_len[7:0]   <= s_axi_wdata[7:0];
                        if (s_axi_wstrb[1]) bist_len[15:8]  <= s_axi_wdata[15:8];
                        if (s_axi_wstrb[2]) bist_len[23:16] <= s_axi_wdata[23:16];
                        if (s_axi_wstrb[3]) bist_len[31:24] <= s_axi_wdata[31:24];
                    end
                    default: ;
                endcase
                axi_bvalid <= 1'b1;
            end

            // Hardware cycle-accurate handshake counters & BIST engine
            if (!rst && out_fire) begin
                latched_dout <= stall_dout;
            end

            if (!rst && bist_busy) begin
                cycle_count <= cycle_count + 32'd1;
                lfsr <= {lfsr[14:0], lfsr[15] ^ lfsr[13] ^ lfsr[12] ^ lfsr[10]};

                if (in_fire) begin
                    sent_count <= sent_count + 32'd1;
                    in_count <= in_count + 32'd1;
                end

                if (out_fire) begin
                    out_count <= out_count + 32'd1;
                    if (stall_dout != (32'hA500_0000 ^ out_count)) begin
                        err_count <= err_count + 32'd1;
                    end
                    if (out_count + 32'd1 == bist_len) begin
                        bist_busy <= 1'b0;
                        bist_done <= 1'b1;
                        bist_pass <= ((in_count + (in_fire ? 32'd1 : 32'd0)) == bist_len) &&
                                     ((err_count + ((stall_dout != (32'hA500_0000 ^ out_count)) ? 32'd1 : 32'd0)) == 32'd0);
                    end
                end
            end else if (!rst) begin
                if (in_fire)  in_count  <= in_count + 32'd1;
                if (out_fire) out_count <= out_count + 32'd1;
            end
        end
    end

    always @(posedge s_axi_aclk) begin
        if (!s_axi_aresetn) begin
            axi_arready <= 1'b0;
            axi_rvalid <= 1'b0;
            araddr <= 0;
            axi_rdata <= 32'd0;
        end else begin
            if (!axi_arready && s_axi_arvalid) begin
                axi_arready <= 1'b1;
                araddr <= s_axi_araddr;
            end else begin
                axi_arready <= 1'b0;
            end
            if (axi_arready && s_axi_arvalid && !axi_rvalid) begin
                axi_rvalid <= 1'b1;
                case (araddr[6:2])
                    5'h00: axi_rdata <= ctrl_reg;
                    5'h01: axi_rdata <= din_reg;
                    5'h02: axi_rdata <= {31'b0, iv_reg};
                    5'h03: axi_rdata <= {31'b0, ory_reg};
                    5'h04: axi_rdata <= stall_dout;
                    5'h05: axi_rdata <= {30'b0, stall_ov, stall_ir};
                    5'h06: axi_rdata <= bist_len;
                    5'h07: axi_rdata <= in_count;
                    5'h08: axi_rdata <= out_count;
                    5'h09: axi_rdata <= err_count;
                    5'h0A: axi_rdata <= {29'b0, bist_pass, bist_done, bist_busy};
                    5'h0B: axi_rdata <= latched_dout;
                    5'h0C: axi_rdata <= cycle_count;
                    default: axi_rdata <= 32'h0;
                endcase
            end else if (axi_rvalid && s_axi_rready) begin
                axi_rvalid <= 1'b0;
            end
        end
    end
endmodule

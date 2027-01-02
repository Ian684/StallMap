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

    reg [31:0] ctrl_reg;
    wire rst = !s_axi_aresetn || ctrl_reg[0];
    reg [31:0] din_reg;
    reg iv_reg, ory_reg;
    reg [3:0] en_reg;

    wire stall_ir, stall_ov;
    wire [31:0] stall_dout;
    stallmap stallmap_inst(
        .clk(s_axi_aclk),
        .rst(rst),
        .en(en_reg),
        .din(din_reg),
        .iv(iv_reg),
        .ir(stall_ir),
        .dout(stall_dout),
        .ov(stall_ov),
        .ory(ory_reg)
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
            din_reg <= 0;
            iv_reg <= 0;
            ory_reg <= 0;
            en_reg <= 4'b1111;
            ctrl_reg <= 32'h1;
        end else begin
            if (axi_bvalid && s_axi_bready) begin
                axi_bvalid <= 1'b0;
            end else if (axi_awready && s_axi_awvalid && axi_wready && s_axi_wvalid) begin
                case (awaddr[6:2])
                    5'h00: begin
                        if (s_axi_wstrb[0]) ctrl_reg <= s_axi_wdata;
                    end
                    5'h01: begin
                        if (s_axi_wstrb[0]) din_reg <= s_axi_wdata;
                    end
                    5'h02: begin
                        iv_reg <= s_axi_wdata[0];
                    end
                    5'h03: begin
                        if (s_axi_wstrb[0]) ory_reg <= s_axi_wdata[0];
                    end
                    default:;
                endcase
                axi_bvalid <= 1'b1;
            end
        end
    end

    always @(posedge s_axi_aclk) begin
        if (!s_axi_aresetn) begin
            axi_arready <= 1'b0;
            axi_rvalid <= 1'b0;
            araddr <= 0;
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
                    5'h00: axi_rdata <= {28'b0, en_reg};
                    5'h01: axi_rdata <= din_reg;
                    5'h02: axi_rdata <= {31'b0, iv_reg};
                    5'h03: axi_rdata <= {31'b0, ory_reg};
                    5'h04: axi_rdata <= stall_dout;
                    5'h05: axi_rdata <= {30'b0, stall_ov, stall_ir};
                    default: axi_rdata <= 32'h0;
                endcase
            end else if (axi_rvalid && s_axi_rready) begin
                axi_rvalid <= 1'b0;
            end
        end
    end
endmodule

function emit(c, depths) {
  const n = c.stages.length,
    w = c.width;
  let text = `// StallMap • single-clock timing replica, identity payload.
// Integrate sm_fifo between your own kernels. sm_stage models timing only.
module sm_fifo #(parameter W=32, D=4)(
 input wire clk,rst, input wire [W-1:0] din, input wire iv, output wire ir,
 output wire [W-1:0] dout, output wire ov, input wire ory);
 localparam P=D<=1?1:$clog2(D);
 reg [P-1:0] rd,wr;
 reg [$clog2(D+1)-1:0] used;
 reg [W-1:0] mem [0:D-1];
 assign ov=!rst && used!=0;
 assign ir=!rst && (used<D || (ov && ory));
 generate if(D==1) begin
   reg [W-1:0] one;
   always @(posedge clk) if(iv && ir) one<=din;
   assign dout=one;
 end else begin
   assign dout=mem[rd<D ? rd : 0];
   always @(posedge clk) if(iv && ir) mem[wr]<=din;
 end endgenerate
 wire push=iv && ir, pop=ov && ory;
 always @(posedge clk) begin
   if(rst) begin rd<=0; wr<=0; used<=0; end
   else begin
     if(push) begin wr<=wr==D-1?0:wr+1'b1; end
     if(pop) rd<=rd==D-1?0:rd+1'b1;
     case({push,pop})
       2'b10: used<=used+1'b1;
       2'b01: used<=used-1'b1;
       default: used<=used;
     endcase
   end
 end
endmodule

module sm_stage #(parameter W=32,L=1,II=1)(
 input wire clk,rst, input wire [W-1:0] din, input wire iv, output wire ir,
 output wire [W-1:0] dout, output wire ov, input wire ory, input wire en);
 reg [L-1:0] v;
 reg [L*W-1:0] data;
 reg [(II<=1?1:$clog2(II))-1:0] wait_count;
 wire advance=!v[L-1] || ory;
 assign ir=!rst && advance && en && wait_count==0;
 assign ov=!rst && v[L-1];
 assign dout=data[L*W-1 -: W];
 always @(posedge clk) begin
   if(rst) begin v<=0; wait_count<=0; end
   else begin
     if(advance) begin
       v<=(v<<1) | (iv && ir);
       data<=(data<<W) | din;
     end
     if(iv && ir) wait_count<=II-1;
     else if(wait_count!=0) wait_count<=wait_count-1'b1;
   end
 end
endmodule

module stallmap(input wire clk,rst, input wire [${n - 1}:0] en,
 input wire [${w - 1}:0] din, input wire iv, output wire ir,
 output wire [${w - 1}:0] dout, output wire ov, input wire ory);
`;
  for (let i = 0; i < 2 * n; i++)
    text += ` wire [${w - 1}:0] d${i}; wire v${i},r${i};\n`;
  text += ` assign d0=din; assign v0=iv; assign ir=r0;
 assign dout=d${2 * n - 1}; assign ov=v${2 * n - 1}; assign r${2 * n - 1}=ory;\n`;
  for (let i = 0; i < 2 * n - 1; i++) {
    let j = i >> 1,
      s = c.stages[j],
      fifo = i % 2;
    text +=
      (fifo
        ? ` sm_fifo #(${w},${depths[j]}) q${j}`
        : ` sm_stage #(${w},${s.latency},${s.ii}) s${j}`) +
      `(clk,rst,d${i},v${i},r${i},d${i + 1},v${i + 1},r${i + 1}${fifo ? "" : ",en[" + j + "]"});\n`;
  }
  return text + "endmodule\n";
}
if (typeof module !== "undefined") module.exports = emit;

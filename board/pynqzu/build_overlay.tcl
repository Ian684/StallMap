set script_dir [file normalize [file dirname [info script]]]
set repo_dir [file normalize [file join $script_dir .. ..]]
set build_dir [file normalize [file join $repo_dir build pynqzu]]
file mkdir $build_dir

create_project -force stallmap_pynqzu $build_dir/vivado -part xczu5eg-sfvc784-1-e

set_property board_part tul.com.tw:pynqzu:part0:1.1 [current_project]
add_files [file join $repo_dir reference stallmap.sv]
add_files [file join $script_dir stallmap_axi_lite.v]
set_property file_type SystemVerilog [get_files *stallmap.sv]
set_property source_mgmt_mode None [current_project]
set_property top stallmap_axi_lite [current_fileset]

ipx::package_project -root_dir $build_dir/ip -vendor user.org -library user -taxonomy /UserIP -import_files -set_current false

set ip_repos [get_property ip_repo_paths [current_project]]
list
lappend ip_repos $build_dir/ip
set_property ip_repo_paths $ip_repos [current_project]
update_ip_catalog

create_bd_design "stallmap_bd"
set ps [create_bd_cell -type ip -vlnv xilinx.com:ip:zynq_ultra_ps_e:3.4 zynq_ultra_ps_e]
apply_bd_automation -rule xilinx.com:bd_rule:zynq_ultra_ps_e -config {apply_board_preset "1" } $ps

set inter [create_bd_cell -type ip -vlnv xilinx.com:ip:axi_interconnect:2.1 axi_interconnect]
set reset [create_bd_cell -type ip -vlnv xilinx.com:ip:proc_sys_reset:5.0 proc_sys_reset]

set ip [create_bd_cell -type ip -vlnv user.org:user:stallmap_axi_lite:1.0 stallmap_axi_lite]

set_property -dict [list CONFIG.NUM_MI {1}] $inter
connect_bd_intf_net [get_bd_intf_pins $ps/M_AXI_HPM0_FPD] [get_bd_intf_pins $inter/S00_AXI]
connect_bd_intf_net [get_bd_intf_pins $inter/M00_AXI] [get_bd_intf_pins $ip/s_axi]
connect_bd_net [get_bd_pins $ps/pl_clk0] [get_bd_pins $inter/ACLK]
connect_bd_net [get_bd_pins $ps/pl_clk0] [get_bd_pins $ps/maxihpm0_fpd_aclk]
connect_bd_net [get_bd_pins $ps/pl_clk0] [get_bd_pins $ps/maxihpm1_fpd_aclk]
connect_bd_net [get_bd_pins $ps/pl_clk0] [get_bd_pins $inter/S00_ACLK]
connect_bd_net [get_bd_pins $ps/pl_clk0] [get_bd_pins $inter/M00_ACLK]
connect_bd_net [get_bd_pins $ps/pl_clk0] [get_bd_pins $ip/s_axi_aclk]
connect_bd_net [get_bd_pins $ps/pl_clk0] [get_bd_pins $reset/slowest_sync_clk]
connect_bd_net [get_bd_pins $ps/pl_resetn0] [get_bd_pins $reset/ext_reset_in]
connect_bd_net [get_bd_pins $reset/peripheral_aresetn] [get_bd_pins $inter/ARESETN]
connect_bd_net [get_bd_pins $reset/peripheral_aresetn] [get_bd_pins $inter/S00_ARESETN]
connect_bd_net [get_bd_pins $reset/peripheral_aresetn] [get_bd_pins $inter/M00_ARESETN]
connect_bd_net [get_bd_pins $reset/peripheral_aresetn] [get_bd_pins $ip/s_axi_aresetn]

assign_bd_address
validate_bd_design
save_bd_design

make_wrapper -files [get_files $build_dir/vivado/stallmap_pynqzu.srcs/sources_1/bd/stallmap_bd/stallmap_bd.bd] -top
add_files -norecurse $build_dir/vivado/stallmap_pynqzu.gen/sources_1/bd/stallmap_bd/hdl/stallmap_bd_wrapper.v
set_property top stallmap_bd_wrapper [current_fileset]
update_compile_order -fileset sources_1

launch_runs impl_1 -to_step write_bitstream -jobs 4
wait_on_run impl_1

open_run impl_1
set impl_dir [get_property DIRECTORY [get_runs impl_1]]
file copy -force [file join $impl_dir stallmap_bd_wrapper.bit] $build_dir/stallmap.bit
set hwh_candidates [list \
  [file join $build_dir vivado stallmap_pynqzu.gen sources_1 bd stallmap_bd hw_handoff stallmap_bd.hwh] \
  [file join $build_dir vivado stallmap_pynqzu.gen sources_1 bd stallmap_bd synth stallmap_bd.hwh] \
  [file join $build_dir vivado stallmap_pynqzu.gen sources_1 bd stallmap_bd stallmap_bd.hwh] \
  [file join $impl_dir stallmap_bd_wrapper.hwh]]
foreach hwh $hwh_candidates {
  if {[file exists $hwh]} {
    file copy -force $hwh $build_dir/stallmap.hwh
    break
  }
}
